import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { createCanvas } from '@napi-rs/canvas';
import {
  type BadgeExportResponse,
  type BadgeRenderData,
  type BadgeResponse,
  type BadgeVerification,
  type CareerExportDownloadResponse,
  emptyBadgeContent,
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

const BASE = '/api/v1/me/badges';
const code = (response: { body: unknown }) => (response.body as { code: string }).code;

/** Faux navigateur d'impression : lit les données comme la page web, puis renvoie un PDF minimal. */
class FakeRenderer implements PdfRenderer {
  readonly enabled = true;
  app!: INestApplication;
  fail = false;
  readonly calls: { url: string; data: BadgeRenderData; replay: number }[] = [];

  async render(url: string): Promise<Buffer> {
    const parsed = new URL(url);
    const id = /\/print\/badge-exports\/([0-9a-f-]{36})$/.exec(parsed.pathname)?.[1];
    const path = `/api/v1/internal/badge-exports/${id}/render-data`;
    const token = parsed.searchParams.get('token') ?? '';
    const response = await request(this.app.getHttpServer()).get(path).query({ token });
    if (response.status !== 200) throw new Error(`render-data HTTP ${response.status}`);
    // Un jeton d'un autre export ne doit jamais ouvrir celui-ci.
    const forged = await request(this.app.getHttpServer())
      .get(path)
      .query({ token: `${Date.now() + 60_000}.faux` });
    this.calls.push({ url, data: response.body as BadgeRenderData, replay: forged.status });
    if (this.fail) throw new Error('navigateur indisponible');
    return Buffer.from('%PDF-1.7\n% badge de test\n%%EOF\n');
  }
}

// Parcours complets (inscription, images, crédits, export) : marge au-delà des 30 s par défaut.
jest.setTimeout(60_000);

describe('Badges : export PDF payé, révocation et vérification (intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let storage: StorageService;
  let redis: Redis;
  const renderer = new FakeRenderer();

  async function member(): Promise<{ api: ApiClient; userId: string }> {
    const email = uniqueEmail('badgepdf');
    const api = await new ApiClient(app).init();
    await api.post('/api/v1/auth/register', registrationPayload(email));
    await api.post('/api/v1/auth/verify-email', {
      token: extractToken(await waitForEmail(email, 'Confirmez')),
    });
    api.adoptCsrfToken(await api.post('/api/v1/auth/login', { email, password: STRONG_PASSWORD }));
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { api, userId: user.id };
  }

  async function filledBadge(api: ApiClient): Promise<BadgeResponse> {
    const badge = (await api.post(BASE, { title: 'Badge Awa' })).body as BadgeResponse;
    const content = emptyBadgeContent();
    content.holder.fullName = 'Awa Diallo';
    content.holder.jobTitle = 'Responsable des opérations';
    content.company.name = 'Logistique Ouest SA';
    content.category = 'contractor';
    content.validUntil = '2099-12-31';
    await api.patch(`${BASE}/${badge.id}`, { version: badge.version, content });
    const photo = await createCanvas(300, 400).encode('jpeg', 90);
    return (
      await api.upload(`${BASE}/${badge.id}/images/photo`, {
        buffer: photo,
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
      })
    ).body as BadgeResponse;
  }

  const exportBadge = (
    api: ApiClient,
    id: string,
    key = randomUUID(),
    declarationAccepted = true,
    format: 'card' | 'a4' = 'card',
  ) => api.post(`${BASE}/${id}/exports`, { idempotencyKey: key, declarationAccepted, format });
  const token = (badge: BadgeResponse) => badge.verificationPath.split('/').at(-1) as string;
  const verify = (badge: BadgeResponse) =>
    request(app.getHttpServer()).get(`/api/v1/badges/verify/${token(badge)}`);

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder.overrideProvider(PDF_RENDERER).useValue(renderer),
    );
    renderer.app = app;
    prisma = app.get(PrismaService);
    storage = app.get(StorageService);
    redis = app.get<Redis>(REDIS_CLIENT);
  });

  // Limites par adresse (inscriptions, exports) remises à zéro : chaque test part d'un état propre.
  beforeEach(async () => {
    await redis.flushdb();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reste fermé tant que l’administration n’a pas fixé le prix, sans rien débiter', async () => {
    await prisma.serviceCreditCost.deleteMany({ where: { service: 'doc_badge' } });
    const { api, userId } = await member();
    const badge = await filledBadge(api);
    await givePaidCredits(prisma, userId, 50);
    expect(badge.cost).toBeNull();
    const refused = await exportBadge(api, badge.id);
    expect(refused.status).toBe(503);
    expect(code(refused)).toBe('CAREER_EXPORT_PRICE_MISSING');
    expect((await api.get(`${BASE}/${badge.id}`)).body).toMatchObject({
      balance: 50,
      issued: false,
    });
    expect((await verify(badge)).status).toBe(404);
  });

  describe('avec un prix fixé par l’administration', () => {
    beforeAll(async () => {
      await prisma.serviceCreditCost.create({
        data: {
          service: 'doc_badge',
          credits: 12,
          reason: 'Prix de test',
          effectiveFrom: new Date(Date.now() - 1000),
        },
      });
    });

    it('exige la déclaration d’autorisation avant tout export', async () => {
      const { api, userId } = await member();
      const badge = await filledBadge(api);
      await givePaidCredits(prisma, userId, 50);
      const refused = await exportBadge(api, badge.id, randomUUID(), false);
      expect(refused.status).toBe(400);
      expect(code(refused)).toBe('VALIDATION_FAILED');
      expect(((await api.get(`${BASE}/${badge.id}`)).body as BadgeResponse).balance).toBe(50);
    });

    it('débite une fois, conserve la déclaration, rend le PDF et ouvre la vérification', async () => {
      const { api, userId } = await member();
      const badge = await filledBadge(api);
      await givePaidCredits(prisma, userId, 50);
      expect((await verify(badge)).status).toBe(404);

      const key = randomUUID();
      const first = (await exportBadge(api, badge.id, key)).body as BadgeExportResponse;
      expect(first.status).toBe('ready');
      expect(first.badge).toMatchObject({ balance: 38, cost: 12, issued: true });
      expect(first.badge.exports[0]).toMatchObject({ charged: true, status: 'ready' });

      // Données d'impression : contenu, images en data URI, adresse de vérification complète.
      const call = renderer.calls.at(-1)!;
      expect(call.url).toMatch(/\/fr\/print\/badge-exports\/[0-9a-f-]{36}\?token=/);
      expect(call.data.content.holder.fullName).toBe('Awa Diallo');
      expect(call.data.images.photo).toMatch(/^data:image\/jpeg;base64,/);
      expect(call.data.verificationUrl).toMatch(new RegExp(`/verify/badge/${token(badge)}$`));
      expect(call.replay).toBe(404);
      // Une fois l'export terminé, le jeton n'ouvre plus rien.
      const parsed = new URL(call.url);
      const after = await request(app.getHttpServer())
        .get(`/api/v1/internal/badge-exports/${first.id}/render-data`)
        .query({ token: parsed.searchParams.get('token') ?? '' });
      expect(after.status).toBe(404);

      // Double clic : même export, aucun second débit.
      const again = (await exportBadge(api, badge.id, key)).body as BadgeExportResponse;
      expect(again.id).toBe(first.id);
      expect(again.badge.balance).toBe(38);
      // Ré-export pendant la période gratuite.
      const free = (await exportBadge(api, badge.id)).body as BadgeExportResponse;
      expect(free.badge.balance).toBe(38);
      expect(free.badge.exports[0]).toMatchObject({ charged: false, status: 'ready' });
      // Feuille A4 (imprimante de bureau), couverte par le même paiement.
      const sheet = (await exportBadge(api, badge.id, randomUUID(), true, 'a4'))
        .body as BadgeExportResponse;
      expect(sheet.badge.balance).toBe(38);
      expect(sheet.badge.exports[0]).toMatchObject({
        format: 'a4',
        charged: false,
        status: 'ready',
      });
      expect(renderer.calls.at(-1)?.data.format).toBe('a4');
      expect(
        (
          await api.post(`${BASE}/${badge.id}/exports`, {
            idempotencyKey: randomUUID(),
            declarationAccepted: true,
            format: 'a3',
          })
        ).status,
      ).toBe(400);

      const stored = await prisma.professionalBadgeExport.findUniqueOrThrow({
        where: { id: first.id },
      });
      expect(stored.declarationVersion).toBe('2026-12-07');
      expect(stored.declaredAt).toBeInstanceOf(Date);

      const link = (await api.get(`${BASE}/${badge.id}/exports/${first.id}/download`))
        .body as CareerExportDownloadResponse;
      const served = await fetch(link.url);
      expect(served.status).toBe(200);
      expect(Buffer.from(await served.arrayBuffer()).toString('latin1')).toContain('%PDF-1.7');

      const verification = (await verify(badge)).body as BadgeVerification;
      expect(verification).toMatchObject({
        status: 'valid',
        holderName: 'Awa Diallo',
        jobTitle: 'Responsable des opérations',
        companyName: 'Logistique Ouest SA',
        category: 'contractor',
        validUntil: '2099-12-31',
        revokedAt: null,
        hasPhoto: true,
      });
      // Aucun contact privé ni identifiant interne sur la page publique.
      expect(Object.keys(verification).sort()).toEqual([
        'category',
        'companyName',
        'hasPhoto',
        'holderName',
        'issuedAt',
        'jobTitle',
        'revokedAt',
        'status',
        'validUntil',
      ]);
      const photo = await request(app.getHttpServer()).get(
        `/api/v1/badges/verify/${token(badge)}/photo`,
      );
      expect(photo.status).toBe(200);
      expect(photo.headers['content-type']).toBe('image/jpeg');
    });

    it('signale un badge expiré et masque la photo si le titulaire le demande', async () => {
      const { api, userId } = await member();
      const badge = await filledBadge(api);
      await givePaidCredits(prisma, userId, 50);
      await exportBadge(api, badge.id);
      const current = (await api.get(`${BASE}/${badge.id}`)).body as BadgeResponse;
      await api.patch(`${BASE}/${badge.id}`, {
        version: current.version,
        content: { ...current.content, validUntil: '2020-01-31', showPhotoOnVerification: false },
      });
      expect((await verify(badge)).body as BadgeVerification).toMatchObject({
        status: 'expired',
        hasPhoto: false,
      });
      expect(
        (await request(app.getHttpServer()).get(`/api/v1/badges/verify/${token(badge)}/photo`))
          .status,
      ).toBe(404);
    });

    it('révoque définitivement : vérification « révoqué », photo masquée, export fermé', async () => {
      const { api, userId } = await member();
      const other = await member();
      const badge = await filledBadge(api);
      await givePaidCredits(prisma, userId, 50);
      await exportBadge(api, badge.id);

      expect((await other.api.post(`${BASE}/${badge.id}/revoke`)).status).toBe(404);
      const revoked = (await api.post(`${BASE}/${badge.id}/revoke`)).body as BadgeResponse;
      expect(revoked.revokedAt).not.toBeNull();
      const twice = (await api.post(`${BASE}/${badge.id}/revoke`)).body as BadgeResponse;
      expect(twice.revokedAt).toBe(revoked.revokedAt);

      expect((await verify(badge)).body as BadgeVerification).toMatchObject({
        status: 'revoked',
        hasPhoto: false,
      });
      const refused = await exportBadge(api, badge.id);
      expect(refused.status).toBe(422);
      expect(code(refused)).toBe('BADGE_REVOKED');
    });

    it('échec d’impression : rien n’est perdu, le nouvel essai ne repaie pas', async () => {
      const { api, userId } = await member();
      const badge = await filledBadge(api);
      await givePaidCredits(prisma, userId, 50);
      renderer.fail = true;
      const failed = await exportBadge(api, badge.id);
      renderer.fail = false;
      expect(failed.status).toBe(503);
      expect(code(failed)).toBe('CAREER_EXPORT_FAILED');
      expect((await verify(badge)).status).toBe(404);
      const retried = (await exportBadge(api, badge.id)).body as BadgeExportResponse;
      expect(retried.status).toBe('ready');
      // Un seul débit au total : le paiement de l'essai manqué couvre le nouvel essai.
      expect(retried.badge.balance).toBe(38);
    });

    it('cloisonne exports et téléchargements, et efface les PDF avec le badge', async () => {
      const { api, userId } = await member();
      const other = await member();
      const badge = await filledBadge(api);
      await givePaidCredits(prisma, userId, 50);
      const done = (await exportBadge(api, badge.id)).body as BadgeExportResponse;
      expect((await exportBadge(other.api, badge.id)).status).toBe(404);
      expect((await other.api.get(`${BASE}/${badge.id}/exports/${done.id}/download`)).status).toBe(
        404,
      );

      const stored = await prisma.professionalBadgeExport.findUniqueOrThrow({
        where: { id: done.id },
      });
      expect((await api.delete(`${BASE}/${badge.id}`)).status).toBe(204);
      await expect(storage.read(stored.storageKey as string)).rejects.toThrow();
      expect((await verify(badge)).status).toBe(404);
      // Le paiement reste pour la comptabilité.
      expect(await prisma.professionalBadgePass.count({ where: { badgeId: badge.id } })).toBe(1);
    });
  });
});
