import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  BADGE_LIMITS,
  BADGE_TEMPLATES,
  type BadgeImageSlot,
  type BadgeResponse,
  type BadgeSummary,
  type BadgeTemplate,
  type BadgeUpdateInput,
  DEFAULT_BADGE_TEMPLATE,
  emptyBadgeContent,
  ERROR_CODES,
  type Locale,
} from '@opportinities/shared';
import { uuidv7 } from '../common/uuid-v7';
import { type Prisma, type ProfessionalBadge } from '../generated/prisma/client';
import { FinancialSettingsService } from '../finance/financial-settings.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  type ImageFit,
  InvalidImageError,
  processImage,
  type UploadedImage,
} from '../storage/image-processing';
import { StorageService } from '../storage/storage.service';
import { normalizeBadge, readBadgeContent } from './badge-content';

/** Colonne de stockage de chaque image. */
const IMAGE_COLUMN = {
  photo: 'photoStorageKey',
  logo: 'logoStorageKey',
  secondaryLogo: 'secondaryLogoStorageKey',
} as const satisfies Record<BadgeImageSlot, keyof ProfessionalBadge>;

const { photo, logo } = BADGE_LIMITS;
/** Photo : portrait 3:4 recadré (le navigateur l'a déjà cadré). Logos : proportions conservées. */
const IMAGE_FIT: Record<BadgeImageSlot, ImageFit> = {
  photo: { mode: 'cover', width: photo.width, height: photo.height, quality: 88 },
  logo: { mode: 'contain', width: logo.width, height: logo.height },
  secondaryLogo: { mode: 'contain', width: logo.width, height: logo.height },
};

/** Identifiant d'une image (nom du fichier) : change à chaque remplacement, pour le cache. */
const imageVersion = (key: string | null) =>
  key ? { version: key.slice(key.lastIndexOf('/') + 1, key.lastIndexOf('.')) } : null;

const isTemplate = (value: string): value is BadgeTemplate =>
  (BADGE_TEMPLATES as readonly string[]).includes(value);

function toSummary(row: ProfessionalBadge): BadgeSummary {
  const content = readBadgeContent(row.content);
  return {
    id: row.id,
    title: row.title,
    templateKey: isTemplate(row.templateKey) ? row.templateKey : DEFAULT_BADGE_TEMPLATE,
    language: row.language,
    holderName: content.holder.fullName,
    companyName: content.company.name,
    hasPhoto: row.photoStorageKey !== null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Partie de la réponse tirée de la ligne seule ; le service y ajoute exports, prix et solde. */
type BadgeBase = Omit<
  BadgeResponse,
  'issued' | 'exports' | 'cost' | 'balance' | 'coveredUntil' | 'reexportWindowDays'
>;

function toBase(row: ProfessionalBadge): BadgeBase {
  return {
    ...toSummary(row),
    content: readBadgeContent(row.content),
    images: {
      photo: imageVersion(row.photoStorageKey),
      logo: imageVersion(row.logoStorageKey),
      secondaryLogo: imageVersion(row.secondaryLogoStorageKey),
    },
    verificationPath: `/verify/badge/${row.verificationToken}`,
    version: row.version,
    revokedAt: row.revokedAt?.toISOString() ?? null,
  };
}

/**
 * Badges professionnels de l'utilisateur : création, modification avec version optimiste,
 * suppression, et images (photo, logos) en stockage privé, accessibles au seul propriétaire.
 */
@Injectable()
export class BadgesService {
  private readonly logger = new Logger(BadgesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly settings: FinancialSettingsService,
  ) {}

  /** Réponse complète : exports récents, prix en vigueur, solde et période de ré-export. */
  async respond(userId: string, row: ProfessionalBadge): Promise<BadgeResponse> {
    const [exports, issued, account, cost, pass, windowDays] = await Promise.all([
      this.prisma.professionalBadgeExport.findMany({
        where: { badgeId: row.id },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.professionalBadgeExport.count({ where: { badgeId: row.id, status: 'ready' } }),
      this.prisma.creditAccount.findUnique({ where: { userId }, select: { balance: true } }),
      this.settings.requireCost('doc_badge').catch(() => null),
      this.prisma.professionalBadgePass.findFirst({
        where: { badgeId: row.id },
        orderBy: { createdAt: 'desc' },
        select: { validUntil: true },
      }),
      this.settings
        .require('studio_reexport_window_days')
        .then((value) => value.toNumber())
        .catch(() => 0),
    ]);
    return {
      ...toBase(row),
      issued: issued > 0,
      exports: exports.map((item) => ({
        id: item.id,
        status: item.status,
        format: item.format === 'a4' ? ('a4' as const) : ('card' as const),
        charged: item.charged,
        sizeBytes: item.sizeBytes,
        createdAt: item.createdAt.toISOString(),
      })),
      cost,
      balance: account?.balance ?? 0,
      coveredUntil: pass && pass.validUntil > new Date() ? pass.validUntil.toISOString() : null,
      reexportWindowDays: windowDays,
    };
  }

  async list(userId: string): Promise<BadgeSummary[]> {
    const rows = await this.prisma.professionalBadge.findMany({
      where: { userId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: BADGE_LIMITS.badgesMax,
    });
    return rows.map(toSummary);
  }

  async create(userId: string, title: string, language: Locale): Promise<BadgeResponse> {
    const count = await this.prisma.professionalBadge.count({ where: { userId, deletedAt: null } });
    if (count >= BADGE_LIMITS.badgesMax) {
      throw new UnprocessableEntityException({ code: ERROR_CODES.BADGE_LIMIT });
    }
    const row = await this.prisma.professionalBadge.create({
      data: {
        userId,
        title,
        language,
        templateKey: DEFAULT_BADGE_TEMPLATE,
        content: emptyBadgeContent() as unknown as Prisma.InputJsonValue,
        // 192 bits aléatoires : la page de vérification ne peut pas être devinée.
        verificationToken: randomBytes(24).toString('base64url'),
      },
    });
    return this.respond(userId, row);
  }

  async get(userId: string, id: string): Promise<BadgeResponse> {
    return this.respond(userId, await this.find(userId, id));
  }

  async update(userId: string, id: string, input: BadgeUpdateInput): Promise<BadgeResponse> {
    await this.find(userId, id);
    const data: Prisma.ProfessionalBadgeUpdateManyMutationInput = { version: { increment: 1 } };
    if (input.title !== undefined) data.title = input.title;
    if (input.language !== undefined) data.language = input.language;
    if (input.templateKey !== undefined) data.templateKey = input.templateKey;
    if (input.content !== undefined) {
      const { content, issues } = normalizeBadge(input.content);
      if (issues.length > 0) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_FAILED,
          details: issues.map((issue) => ({
            field: `content.${issue.field}`,
            rules: [issue.rule],
          })),
        });
      }
      data.content = content as unknown as Prisma.InputJsonValue;
    }
    // Mise à jour conditionnelle : seule la version lue peut être remplacée.
    const result = await this.prisma.professionalBadge.updateMany({
      where: { id, userId, deletedAt: null, version: input.version },
      data,
    });
    if (result.count === 0) {
      throw new ConflictException({ code: ERROR_CODES.BADGE_VERSION_CONFLICT });
    }
    return this.get(userId, id);
  }

  /**
   * Suppression : le badge disparaît (la page de vérification ne répond plus), ses images et
   * ses PDF sont effacés du stockage ; les paiements restent pour la comptabilité.
   */
  async remove(userId: string, id: string): Promise<void> {
    const badge = await this.find(userId, id);
    const exported = await this.prisma.professionalBadgeExport.findMany({
      where: { badgeId: badge.id, storageKey: { not: null } },
      select: { storageKey: true },
    });
    await this.prisma.professionalBadgeExport.updateMany({
      where: { badgeId: badge.id },
      data: { storageKey: null },
    });
    for (const row of exported) await this.discard(row.storageKey);
    await this.prisma.professionalBadge.update({
      where: { id: badge.id },
      data: {
        deletedAt: new Date(),
        photoStorageKey: null,
        logoStorageKey: null,
        secondaryLogoStorageKey: null,
      },
    });
    for (const slot of Object.keys(IMAGE_COLUMN) as BadgeImageSlot[]) {
      await this.discard(badge[IMAGE_COLUMN[slot]]);
    }
  }

  /** Révocation définitive : la page de vérification l'affiche et aucun nouvel export n'est possible. */
  async revoke(userId: string, id: string): Promise<BadgeResponse> {
    const badge = await this.find(userId, id);
    const row = badge.revokedAt
      ? badge
      : await this.prisma.professionalBadge.update({
          where: { id: badge.id },
          data: { revokedAt: new Date() },
        });
    return this.respond(userId, row);
  }

  async uploadImage(
    userId: string,
    id: string,
    slot: BadgeImageSlot,
    file: UploadedImage | undefined,
  ): Promise<BadgeResponse> {
    const badge = await this.find(userId, id);
    let processed;
    try {
      processed = await processImage(file, BADGE_LIMITS.imageMaxBytes, IMAGE_FIT[slot]);
    } catch (error) {
      if (error instanceof InvalidImageError) {
        throw new BadRequestException({ code: ERROR_CODES.BADGE_IMAGE_INVALID });
      }
      throw error;
    }
    const key = `badges/${userId}/${uuidv7()}.${processed.extension}`;
    await this.storage.put(
      key,
      processed.data,
      processed.contentType,
      createHash('sha256').update(processed.data).digest('base64'),
    );
    const updated = await this.prisma.professionalBadge.update({
      where: { id: badge.id },
      data: { [IMAGE_COLUMN[slot]]: key },
    });
    await this.discard(badge[IMAGE_COLUMN[slot]]);
    return this.respond(userId, updated);
  }

  /** Image pour l'aperçu de l'éditeur, réservée au propriétaire (jamais publique). */
  async readImage(
    userId: string,
    id: string,
    slot: BadgeImageSlot,
  ): Promise<{ data: Buffer; contentType: string }> {
    const key = (await this.find(userId, id))[IMAGE_COLUMN[slot]];
    if (!key) throw new NotFoundException({ code: ERROR_CODES.BADGE_IMAGE_NOT_FOUND });
    return {
      data: await this.storage.read(key),
      contentType: key.endsWith('.png') ? 'image/png' : 'image/jpeg',
    };
  }

  async removeImage(userId: string, id: string, slot: BadgeImageSlot): Promise<BadgeResponse> {
    const badge = await this.find(userId, id);
    const updated = await this.prisma.professionalBadge.update({
      where: { id: badge.id },
      data: { [IMAGE_COLUMN[slot]]: null },
    });
    await this.discard(badge[IMAGE_COLUMN[slot]]);
    return this.respond(userId, updated);
  }

  async find(userId: string, id: string): Promise<ProfessionalBadge> {
    const badge = await this.prisma.professionalBadge.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!badge) throw new NotFoundException({ code: ERROR_CODES.BADGE_NOT_FOUND });
    return badge;
  }

  private async discard(key: string | null): Promise<void> {
    if (!key) return;
    await this.storage.remove(key).catch((error: unknown) => {
      this.logger.warn(`Image ${key} non supprimée : ${(error as Error).message}`);
    });
  }
}
