import { type INestApplication } from '@nestjs/common';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import {
  type BusinessCardResponse,
  type BusinessCardSummary,
  emptyBusinessCardContent,
} from '@opportinities/shared';
import type Redis from 'ioredis';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS_CLIENT } from '../src/redis/redis.module';
import { StorageService } from '../src/storage/storage.service';
import { createTestApp } from './create-test-app';
import { ApiClient, registrationPayload, STRONG_PASSWORD, uniqueEmail } from './support/api-client';
import { extractToken, waitForEmail } from './support/mailpit';

const BASE = '/api/v1/me/business-cards';
const code = (response: { body: unknown }) => (response.body as { code: string }).code;

describe('Cartes de visite (intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let storage: StorageService;
  let redis: Redis;

  async function member(): Promise<ApiClient> {
    const email = uniqueEmail('carte');
    const api = await new ApiClient(app).init();
    await api.post('/api/v1/auth/register', registrationPayload(email));
    await api.post('/api/v1/auth/verify-email', {
      token: extractToken(await waitForEmail(email, 'Confirmez')),
    });
    api.adoptCsrfToken(await api.post('/api/v1/auth/login', { email, password: STRONG_PASSWORD }));
    return api;
  }

  beforeAll(async () => {
    app = await createTestApp();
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

  it('crée, enregistre avec contrôles et version, puis liste la carte', async () => {
    const api = await member();
    const card = (await api.post(BASE, { title: 'Carte Awa' })).body as BusinessCardResponse;
    expect(card).toMatchObject({ templateKey: 'classic', version: 1, logo: null });
    expect(card.content).toEqual(emptyBusinessCardContent());

    const content = emptyBusinessCardContent();
    content.person = { fullName: 'Awa Diallo', jobTitle: 'Responsable des opérations' };
    content.company = { name: 'Logistique Ouest SA', tagline: 'Transport et entreposage' };
    content.contact = {
      phone: '+221 33 800 00 00',
      mobile: '+221 77 000 00 00',
      email: 'awa.diallo@logistique-ouest.example',
      website: 'https://logistique-ouest.example',
      address: 'Route de Rufisque, Dakar',
    };
    content.qr = 'website';
    const saved = (
      await api.patch(`${BASE}/${card.id}`, { version: 1, templateKey: 'modern', content })
    ).body as BusinessCardResponse;
    expect(saved).toMatchObject({ version: 2, personName: 'Awa Diallo', content });

    expect((await api.patch(`${BASE}/${card.id}`, { version: 1, title: 'x' })).status).toBe(409);
    const invalid = await api.patch(`${BASE}/${card.id}`, {
      version: 2,
      content: {
        ...content,
        qr: 'fax',
        contact: { ...content.contact, email: 'awa@', website: 'javascript:alert(1)' },
      },
    });
    expect(invalid.status).toBe(400);
    expect(
      (invalid.body as { details: { field: string }[] }).details.map((d) => d.field).sort(),
    ).toEqual(['content.contact.email', 'content.contact.website', 'content.qr']);
    expect(((await api.get(BASE)).body as BusinessCardSummary[]).map((c) => c.id)).toEqual([
      card.id,
    ]);
  });

  it('logo en PNG (proportions conservées), cloisonnement et suppression', async () => {
    const owner = await member();
    const other = await member();
    const card = (await owner.post(BASE, { title: 'Carte' })).body as BusinessCardResponse;
    const png = await createCanvas(1600, 400).encode('png');
    const withLogo = (
      await owner.upload(`${BASE}/${card.id}/logo`, {
        buffer: png,
        filename: 'logo.png',
        contentType: 'image/png',
      })
    ).body as BusinessCardResponse;
    expect(withLogo.logo).not.toBeNull();
    const served = await owner.get(`${BASE}/${card.id}/logo`);
    const decoded = await loadImage(served.body as Buffer);
    expect([decoded.width, decoded.height]).toEqual([800, 200]);

    expect((await other.get(`${BASE}/${card.id}`)).status).toBe(404);
    expect((await other.get(`${BASE}/${card.id}/logo`)).status).toBe(404);
    expect(code(await other.patch(`${BASE}/${card.id}`, { version: 1 }))).toBe(
      'BUSINESS_CARD_NOT_FOUND',
    );

    const stored = await prisma.businessCard.findUniqueOrThrow({ where: { id: card.id } });
    expect((await owner.delete(`${BASE}/${card.id}`)).status).toBe(204);
    await expect(storage.read(stored.logoStorageKey as string)).rejects.toThrow();
    expect((await owner.get(`${BASE}/${card.id}`)).status).toBe(404);
  });
});
