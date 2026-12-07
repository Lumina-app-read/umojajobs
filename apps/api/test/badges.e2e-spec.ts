import { type INestApplication } from '@nestjs/common';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import {
  BADGE_LIMITS,
  type BadgeContent,
  type BadgeResponse,
  type BadgeSummary,
  emptyBadgeContent,
} from '@opportinities/shared';
import type Redis from 'ioredis';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS_CLIENT } from '../src/redis/redis.module';
import { StorageService } from '../src/storage/storage.service';
import { createTestApp } from './create-test-app';
import { ApiClient, registrationPayload, STRONG_PASSWORD, uniqueEmail } from './support/api-client';
import { extractToken, waitForEmail } from './support/mailpit';

const BASE = '/api/v1/me/badges';
const code = (response: { body: unknown }) => (response.body as { code: string }).code;

/** Image de test : un rectangle plein, éventuellement transparent. */
async function image(width: number, height: number, type: 'png' | 'jpeg' = 'png') {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(29, 78, 216, 0.5)';
  context.fillRect(0, 0, width, height);
  return type === 'png' ? canvas.encode('png') : canvas.encode('jpeg', 90);
}

function filled(): BadgeContent {
  const content = emptyBadgeContent();
  content.company = {
    name: 'Logistique Ouest SA',
    tagline: 'Transport et entreposage',
    phone: '+221 33 800 00 00',
    email: 'contact@logistique-ouest.example',
    website: 'https://logistique-ouest.example',
    address: 'Route de Rufisque, Dakar',
  };
  content.holder = {
    fullName: 'Awa Diallo',
    jobTitle: 'Responsable des opérations',
    department: 'Exploitation',
    employeeId: 'LO-2041',
    phone: '+221 77 000 00 00',
    email: 'awa.diallo@logistique-ouest.example',
  };
  content.category = 'contractor';
  content.validUntil = '2027-12-31';
  content.accentColor = '#047857';
  content.returnNotice = 'Merci de rapporter ce badge à l’accueil.';
  return content;
}

describe('Badges professionnels (intégration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let storage: StorageService;
  let redis: Redis;

  async function member(): Promise<{ api: ApiClient; userId: string }> {
    const email = uniqueEmail('badge');
    const api = await new ApiClient(app).init();
    await api.post('/api/v1/auth/register', registrationPayload(email));
    await api.post('/api/v1/auth/verify-email', {
      token: extractToken(await waitForEmail(email, 'Confirmez')),
    });
    api.adoptCsrfToken(await api.post('/api/v1/auth/login', { email, password: STRONG_PASSWORD }));
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return { api, userId: user.id };
  }

  const create = async (api: ApiClient, title = 'Badge Logistique Ouest') =>
    (await api.post(BASE, { title })).body as BadgeResponse;
  const upload = (api: ApiClient, id: string, slot: string, buffer: Buffer, type = 'image/png') =>
    api.upload(`${BASE}/${id}/images/${slot}`, {
      buffer,
      filename: type === 'image/png' ? 'image.png' : 'image.jpg',
      contentType: type,
    });

  beforeAll(async () => {
    app = await createTestApp();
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

  it('crée un badge vide, avec un lien de vérification impossible à deviner', async () => {
    const { api } = await member();
    const badge = await create(api);
    expect(badge).toMatchObject({
      title: 'Badge Logistique Ouest',
      templateKey: 'corporate',
      language: 'fr',
      version: 1,
      content: emptyBadgeContent(),
      images: { photo: null, logo: null, secondaryLogo: null },
    });
    expect(badge.verificationPath).toMatch(/^\/verify\/badge\/[A-Za-z0-9_-]{32}$/);
    const other = await create(api, 'Second badge');
    expect(other.verificationPath).not.toBe(badge.verificationPath);
    const list = (await api.get(BASE)).body as BadgeSummary[];
    expect(list.map((item) => item.id)).toEqual([other.id, badge.id]);
  });

  it('enregistre le contenu, refuse une version périmée et les formats invalides', async () => {
    const { api } = await member();
    const badge = await create(api);
    const content = filled();
    const saved = (
      await api.patch(`${BASE}/${badge.id}`, {
        version: badge.version,
        templateKey: 'modern',
        title: 'Badge Awa',
        content: {
          ...content,
          unknown: 'ignoré',
          holder: { ...content.holder, fullName: ' Awa Diallo ' },
        },
      })
    ).body as BadgeResponse;
    expect(saved).toMatchObject({
      version: 2,
      templateKey: 'modern',
      title: 'Badge Awa',
      holderName: 'Awa Diallo',
      companyName: 'Logistique Ouest SA',
      content,
    });

    const stale = await api.patch(`${BASE}/${badge.id}`, { version: 1, title: 'Ancien' });
    expect(stale.status).toBe(409);
    expect(code(stale)).toBe('BADGE_VERSION_CONFLICT');

    const invalid = await api.patch(`${BASE}/${badge.id}`, {
      version: 2,
      content: {
        ...content,
        validUntil: '2027-02-30',
        accentColor: 'red',
        category: 'directeur',
        holder: { ...content.holder, email: 'pas-un-email', fullName: 'x'.repeat(81) },
        company: { ...content.company, website: 'javascript:alert(1)' },
      },
    });
    expect(invalid.status).toBe(400);
    const fields = (invalid.body as { details: { field: string }[] }).details.map((d) => d.field);
    expect(fields.sort()).toEqual(
      [
        'content.accentColor',
        'content.category',
        'content.company.website',
        'content.holder.email',
        'content.holder.fullName',
        'content.validUntil',
      ].sort(),
    );
    expect(
      (await api.patch(`${BASE}/${badge.id}`, { version: 2, templateKey: 'baroque' })).status,
    ).toBe(400);
  });

  it('prépare la photo en portrait 3:4 et les logos en PNG, proportions conservées', async () => {
    const { api } = await member();
    const badge = await create(api);

    const withPhoto = (
      await upload(api, badge.id, 'photo', await image(1200, 900, 'jpeg'), 'image/jpeg')
    ).body as BadgeResponse;
    expect(withPhoto.images.photo?.version).toBeTruthy();
    const photo = await api.get(`${BASE}/${badge.id}/images/photo`);
    expect(photo.headers['content-type']).toBe('image/jpeg');
    const decodedPhoto = await loadImage(photo.body as Buffer);
    expect([decodedPhoto.width, decodedPhoto.height]).toEqual([
      BADGE_LIMITS.photo.width,
      BADGE_LIMITS.photo.height,
    ]);

    const withLogo = (await upload(api, badge.id, 'logo', await image(1600, 400)))
      .body as BadgeResponse;
    expect(withLogo.images.logo).not.toBeNull();
    const logo = await api.get(`${BASE}/${badge.id}/images/logo`);
    expect(logo.headers['content-type']).toBe('image/png');
    const decodedLogo = await loadImage(logo.body as Buffer);
    expect([decodedLogo.width, decodedLogo.height]).toEqual([800, 200]);

    // Petit logo : jamais agrandi.
    await upload(api, badge.id, 'secondaryLogo', await image(120, 60));
    const small = await loadImage(
      (await api.get(`${BASE}/${badge.id}/images/secondaryLogo`)).body as Buffer,
    );
    expect([small.width, small.height]).toEqual([120, 60]);

    // Un remplacement efface l'ancienne image du stockage.
    const before = await prisma.professionalBadge.findUniqueOrThrow({ where: { id: badge.id } });
    const replaced = (await upload(api, badge.id, 'logo', await image(400, 400)))
      .body as BadgeResponse;
    expect(replaced.images.logo?.version).not.toBe(withLogo.images.logo?.version);
    await expect(storage.read(before.logoStorageKey as string)).rejects.toThrow();

    const removed = (await api.delete(`${BASE}/${badge.id}/images/logo`)).body as BadgeResponse;
    expect(removed.images.logo).toBeNull();
    expect(code(await api.get(`${BASE}/${badge.id}/images/logo`))).toBe('BADGE_IMAGE_NOT_FOUND');
  });

  it('refuse les fichiers qui ne sont pas des images et les emplacements inconnus', async () => {
    const { api } = await member();
    const badge = await create(api);
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    expect(code(await upload(api, badge.id, 'logo', svg, 'image/svg+xml'))).toBe(
      'BADGE_IMAGE_INVALID',
    );
    expect(code(await upload(api, badge.id, 'photo', Buffer.from('MZ programme')))).toBe(
      'BADGE_IMAGE_INVALID',
    );
    expect((await upload(api, badge.id, 'signature', await image(10, 10))).status).toBe(400);
    expect(
      (await upload(api, badge.id, 'photo', Buffer.alloc(BADGE_LIMITS.imageMaxBytes + 1))).status,
    ).toBe(413);
  });

  it('cloisonne les badges et efface les images à la suppression', async () => {
    const owner = await member();
    const other = await member();
    const badge = await create(owner.api);
    await upload(owner.api, badge.id, 'photo', await image(300, 400, 'jpeg'), 'image/jpeg');
    const url = `${BASE}/${badge.id}`;

    expect((await other.api.get(url)).status).toBe(404);
    expect((await other.api.get(`${url}/images/photo`)).status).toBe(404);
    expect((await other.api.patch(url, { version: 1, title: 'Pris' })).status).toBe(404);
    expect((await upload(other.api, badge.id, 'logo', await image(10, 10))).status).toBe(404);
    expect((await other.api.delete(url)).status).toBe(404);
    expect((await new ApiClient(app).init().then((anonymous) => anonymous.get(url))).status).toBe(
      401,
    );

    const stored = await prisma.professionalBadge.findUniqueOrThrow({ where: { id: badge.id } });
    expect((await owner.api.delete(url)).status).toBe(204);
    await expect(storage.read(stored.photoStorageKey as string)).rejects.toThrow();
    expect((await owner.api.get(url)).status).toBe(404);
    expect((await owner.api.get(BASE)).body as BadgeSummary[]).toEqual([]);
  });

  it('limite le nombre de badges par compte', async () => {
    const { api, userId } = await member();
    await prisma.professionalBadge.createMany({
      data: Array.from({ length: BADGE_LIMITS.badgesMax }, (_, index) => ({
        userId,
        title: `Badge ${index}`,
        language: 'fr' as const,
        templateKey: 'corporate',
        content: {},
        verificationToken: `limite-${userId}-${index}`,
      })),
    });
    const refused = await api.post(BASE, { title: 'Un de trop' });
    expect(refused.status).toBe(422);
    expect(code(refused)).toBe('BADGE_LIMIT');
  });
});
