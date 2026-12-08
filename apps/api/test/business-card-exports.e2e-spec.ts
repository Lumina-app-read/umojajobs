import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { createCanvas } from '@napi-rs/canvas';
import {
  type BusinessCardExportResponse,
  type BusinessCardRenderData,
  type BusinessCardResponse,
  type CareerExportDownloadResponse,
  emptyBusinessCardContent,
} from '@opportinities/shared';
import request from 'supertest';
import type Redis from 'ioredis';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS_CLIENT } from '../src/redis/redis.module';
import { StorageService } from '../src/storage/storage.service';
import { PDF_RENDERER, type PdfRenderer } from '../src/studio/pdf-renderer';
import { createTestApp } from './create-test-app';
import { ApiClient, registrationPayload, STRONG_PASSWORD, uniqueEmail } from './support/api-client';
import { extractToken, waitForEmail } from './support/mailpit';
import { givePaidCredits } from './support/paid-credits';

const BASE = '/api/v1/me/business-cards';
const code = (response: { body: unknown }) => (response.body as { code: string }).code;

/** Faux navigateur d'impression : lit les données comme la page web, puis renvoie un PDF minimal. */
class FakeRenderer implements PdfRenderer {
  readonly enabled = true;
  app!: INestApplication;
  fail = false;
  readonly calls: { url: string; data: BusinessCardRenderData; replay: number }[] = [];

  async render(url: string): Promise<Buffer> {
    const parsed = new URL(url);
    const id = /\/print\/business-card-exports\/([0-9a-f-]{36})$/.exec(parsed.pathname)?.[1];
    const path = `/api/v1/internal/business-card-exports/${id}/render-data`;
    const token = parsed.searchParams.get('token') ?? '';
    const response = await request(this.app.getHttpServer()).get(path).query({ token });
    if (response.status !== 200) throw new Error(`render-data HTTP ${response.status}`);
    const forged = await request(this.app.getHttpServer())
      .get(path)
      .query({ token: `${Date.now() + 60_000}.faux` });
    this.calls.push({ url, data: response.body as BusinessCardRenderData, replay: forged.status });
    if (this.fail) throw new Error('navigateur indisponible');
    return Buffer.from('%PDF-1.7\n% carte de test\n%%EOF\n');
  }
}

jest.setTimeout(60_000);

describe('Cartes de visite : export PDF payé (intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let storage: StorageService;
  let redis: Redis;
  const renderer = new FakeRenderer();

  async function member(): Promise<{ api: ApiClient; userId: string }> {
    const email = uniqueEmail('cardpdf');
    const api = await new ApiClient(app).init();
    await api.post('/api/v1/auth/register', registrationPayload(email));
    await api.post('/api/v1/auth/verify-email', {
      token: extractToken(await waitForEmail(email, 'Confirmez')),
    });
    api.adoptCsrfToken(await api.post('/api/v1/auth/login', { email, password: STRONG_PASSWORD }));
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { api, userId: user.id };
  }

  async function filledCard(api: ApiClient): Promise<BusinessCardResponse> {
    const card = (await api.post(BASE, { title: 'Carte Awa' })).body as BusinessCardResponse;
    const content = emptyBusinessCardContent();
    content.person.fullName = 'Awa Diallo';
    content.company.name = 'Logistique Ouest SA';
    content.contact.email = 'awa@logistique-ouest.example';
    await api.patch(`${BASE}/${card.id}`, { version: card.version, content, templateKey: 'band' });
    const logo = await createCanvas(400, 200).encode('png');
    return (
      await api.upload(`${BASE}/${card.id}/logo`, {
        buffer: logo,
        filename: 'logo.png',
        contentType: 'image/png',
      })
    ).body as BusinessCardResponse;
  }

  const exportCard = (
    api: ApiClient,
    id: string,
    key = randomUUID(),
    declarationAccepted = true,
    format: 'card' | 'a4' = 'card',
  ) => api.post(`${BASE}/${id}/exports`, { idempotencyKey: key, declarationAccepted, format });

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder.overrideProvider(PDF_RENDERER).useValue(renderer),
    );
    renderer.app = app;
    prisma = app.get(PrismaService);
    storage = app.get(StorageService);
    redis = app.get<Redis>(REDIS_CLIENT);
  });

  beforeEach(async () => {
    await redis.flushdb();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reste fermé tant que l’administration n’a pas fixé le prix, sans rien débiter', async () => {
    await prisma.serviceCreditCost.deleteMany({ where: { service: 'doc_business_card' } });
    const { api, userId } = await member();
    const card = await filledCard(api);
    await givePaidCredits(prisma, userId, 50);
    expect(card.cost).toBeNull();
    const refused = await exportCard(api, card.id);
    expect(refused.status).toBe(503);
    expect(code(refused)).toBe('CAREER_EXPORT_PRICE_MISSING');
    expect(((await api.get(`${BASE}/${card.id}`)).body as BusinessCardResponse).balance).toBe(50);
  });

  describe('avec un prix fixé par l’administration', () => {
    beforeAll(async () => {
      await prisma.serviceCreditCost.create({
        data: {
          service: 'doc_business_card',
          credits: 9,
          reason: 'Prix de test',
          effectiveFrom: new Date(Date.now() - 1000),
        },
      });
    });

    it('exige la déclaration d’autorisation et un format connu', async () => {
      const { api, userId } = await member();
      const card = await filledCard(api);
      await givePaidCredits(prisma, userId, 50);
      const refused = await exportCard(api, card.id, randomUUID(), false);
      expect(refused.status).toBe(400);
      expect(code(refused)).toBe('VALIDATION_FAILED');
      const bad = await api.post(`${BASE}/${card.id}/exports`, {
        idempotencyKey: randomUUID(),
        declarationAccepted: true,
        format: 'a3',
      });
      expect(bad.status).toBe(400);
      expect(((await api.get(`${BASE}/${card.id}`)).body as BusinessCardResponse).balance).toBe(50);
    });

    it('débite une fois, conserve la déclaration, rend le PDF, ré-exports gratuits', async () => {
      const { api, userId } = await member();
      const card = await filledCard(api);
      await givePaidCredits(prisma, userId, 50);

      const key = randomUUID();
      const first = (await exportCard(api, card.id, key)).body as BusinessCardExportResponse;
      expect(first.status).toBe('ready');
      expect(first.card).toMatchObject({ balance: 41, cost: 9 });
      expect(first.card.exports[0]).toMatchObject({ charged: true, status: 'ready' });

      const call = renderer.calls.at(-1)!;
      expect(call.url).toMatch(/\/fr\/print\/business-card-exports\/[0-9a-f-]{36}\?token=/);
      expect(call.data).toMatchObject({ format: 'card', templateKey: 'band' });
      expect(call.data.content.person.fullName).toBe('Awa Diallo');
      expect(call.data.logo).toMatch(/^data:image\/png;base64,/);
      expect(call.replay).toBe(404);
      const after = await request(app.getHttpServer())
        .get(`/api/v1/internal/business-card-exports/${first.id}/render-data`)
        .query({ token: new URL(call.url).searchParams.get('token') ?? '' });
      expect(after.status).toBe(404);

      const again = (await exportCard(api, card.id, key)).body as BusinessCardExportResponse;
      expect(again.id).toBe(first.id);
      expect(again.card.balance).toBe(41);
      const sheet = (await exportCard(api, card.id, randomUUID(), true, 'a4'))
        .body as BusinessCardExportResponse;
      expect(sheet.card.balance).toBe(41);
      expect(sheet.card.exports[0]).toMatchObject({ format: 'a4', charged: false });
      expect(renderer.calls.at(-1)?.data.format).toBe('a4');

      const stored = await prisma.businessCardExport.findUniqueOrThrow({
        where: { id: first.id },
      });
      expect(stored.declarationVersion).toBe('2026-12-08');
      const link = (await api.get(`${BASE}/${card.id}/exports/${first.id}/download`))
        .body as CareerExportDownloadResponse;
      const served = await fetch(link.url);
      expect(Buffer.from(await served.arrayBuffer()).toString('latin1')).toContain('%PDF-1.7');
    });

    it('échec d’impression : le nouvel essai ne repaie pas', async () => {
      const { api, userId } = await member();
      const card = await filledCard(api);
      await givePaidCredits(prisma, userId, 50);
      renderer.fail = true;
      const failed = await exportCard(api, card.id);
      renderer.fail = false;
      expect(failed.status).toBe(503);
      expect(code(failed)).toBe('CAREER_EXPORT_FAILED');
      const retried = (await exportCard(api, card.id)).body as BusinessCardExportResponse;
      expect(retried.status).toBe('ready');
      expect(retried.card.balance).toBe(41);
    });

    it('cloisonne exports et téléchargements, et efface les PDF avec la carte', async () => {
      const { api, userId } = await member();
      const other = await member();
      const card = await filledCard(api);
      await givePaidCredits(prisma, userId, 50);
      const done = (await exportCard(api, card.id)).body as BusinessCardExportResponse;
      expect((await exportCard(other.api, card.id)).status).toBe(404);
      expect((await other.api.get(`${BASE}/${card.id}/exports/${done.id}/download`)).status).toBe(
        404,
      );
      const stored = await prisma.businessCardExport.findUniqueOrThrow({
        where: { id: done.id },
      });
      expect((await api.delete(`${BASE}/${card.id}`)).status).toBe(204);
      await expect(storage.read(stored.storageKey as string)).rejects.toThrow();
      expect(await prisma.businessCardPass.count({ where: { cardId: card.id } })).toBe(1);
    });
  });
});
