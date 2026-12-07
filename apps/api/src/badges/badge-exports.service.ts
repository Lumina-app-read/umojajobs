import { createHash } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BADGE_DECLARATION_VERSION,
  BADGE_TEMPLATES,
  type BadgeExportResponse,
  type BadgeImageSlot,
  type BadgePrintFormat,
  type BadgeRenderData,
  type BadgeTemplate,
  type BadgeVerification,
  type CareerExportDownloadResponse,
  DEFAULT_BADGE_TEMPLATE,
  ERROR_CODES,
} from '@opportinities/shared';
import { uuidv7 } from '../common/uuid-v7';
import { type EnvironmentVariables } from '../config/env.validation';
import { CreditsService } from '../finance/credits.service';
import { FinancialSettingsService } from '../finance/financial-settings.service';
import {
  Prisma,
  type ProfessionalBadge,
  type ProfessionalBadgeExport,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { safeFileName } from '../storage/pdf-inspection';
import { StorageService } from '../storage/storage.service';
import { PDF_RENDERER, type PdfRenderer } from '../studio/pdf-renderer';
import { RenderTokenService } from '../studio/render-token';
import { readBadgeContent } from './badge-content';
import { BadgesService } from './badges.service';

type Tx = Prisma.TransactionClient;
const DAY_MS = 24 * 60 * 60 * 1000;

const IMAGE_COLUMN = {
  photo: 'photoStorageKey',
  logo: 'logoStorageKey',
  secondaryLogo: 'secondaryLogoStorageKey',
} as const satisfies Record<BadgeImageSlot, keyof ProfessionalBadge>;

/** Les jetons d'impression des badges ont leur propre préfixe : jamais valables pour un CV. */
const tokenSubject = (exportId: string) => `badge:${exportId}`;

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/** Jour calendaire UTC « AAAA-MM-JJ » : une validité « jusqu'au 31 » couvre toute la journée du 31. */
const todayUtc = () => new Date().toISOString().slice(0, 10);

/**
 * Export PDF des badges (recto et verso au format carte) et page publique de vérification.
 * Le paiement suit les règles du Studio : un débit ouvre une période de ré-exports gratuits,
 * un double clic ne débite jamais deux fois, un échec technique ne fait pas payer à nouveau.
 * Chaque export conserve la déclaration d'autorisation acceptée par l'utilisateur.
 */
@Injectable()
export class BadgeExportsService {
  private readonly logger = new Logger(BadgeExportsService.name);
  private readonly renderBaseUrl: string;
  private readonly siteUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly settings: FinancialSettingsService,
    private readonly credits: CreditsService,
    private readonly badges: BadgesService,
    private readonly tokens: RenderTokenService,
    @Inject(PDF_RENDERER) private readonly renderer: PdfRenderer,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.renderBaseUrl = config.get('STUDIO_RENDER_BASE_URL', { infer: true }).replace(/\/$/, '');
    this.siteUrl = config.get('APP_URL', { infer: true }).replace(/\/$/, '');
  }

  async export(
    userId: string,
    id: string,
    idempotencyKey: string,
    format: BadgePrintFormat,
  ): Promise<BadgeExportResponse> {
    const badge = await this.badges.find(userId, id);
    const replay = await this.findExport(id, idempotencyKey);
    if (replay) return this.respond(userId, replay);
    if (badge.revokedAt)
      throw new UnprocessableEntityException({ code: ERROR_CODES.BADGE_REVOKED });
    // Rien n'est débité si l'impression est impossible (navigateur non configuré).
    if (!this.renderer.enabled) {
      throw new ServiceUnavailableException({ code: ERROR_CODES.CAREER_EXPORT_FAILED });
    }

    let created: ProfessionalBadgeExport;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const locked = await this.lock(tx, userId, id);
        if (locked.revoked_at) {
          throw new UnprocessableEntityException({ code: ERROR_CODES.BADGE_REVOKED });
        }
        const covering = await this.coveringPass(tx, id);
        const passId = covering?.id ?? (await this.charge(tx, userId, id, idempotencyKey));
        return tx.professionalBadgeExport.create({
          data: {
            badgeId: id,
            passId,
            idempotencyKey,
            charged: !covering,
            title: locked.title,
            format,
            declarationVersion: BADGE_DECLARATION_VERSION,
            declaredAt: new Date(),
          },
        });
      });
    } catch (error) {
      // Double clic : la même clé a déjà créé l'export, rien n'est débité une seconde fois.
      const again = isUniqueViolation(error) ? await this.findExport(id, idempotencyKey) : null;
      if (again) return this.respond(userId, again);
      throw error;
    }

    const finished = await this.render(userId, created);
    if (finished.status !== 'ready') {
      throw new ServiceUnavailableException({ code: ERROR_CODES.CAREER_EXPORT_FAILED });
    }
    return this.respond(userId, finished);
  }

  async download(
    userId: string,
    id: string,
    exportId: string,
  ): Promise<CareerExportDownloadResponse> {
    const row = await this.prisma.professionalBadgeExport.findFirst({
      where: { id: exportId, badgeId: id, badge: { userId, deletedAt: null } },
    });
    if (!row) throw new NotFoundException({ code: ERROR_CODES.CAREER_EXPORT_NOT_FOUND });
    if (row.status !== 'ready' || !row.storageKey) {
      throw new UnprocessableEntityException({ code: ERROR_CODES.CAREER_EXPORT_NOT_READY });
    }
    const signed = await this.storage.signedDownloadUrl(row.storageKey, safeFileName(row.title));
    return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
  }

  /** Données de la page d'impression : jeton signé, export en cours uniquement. */
  async renderData(exportId: string, token: string): Promise<BadgeRenderData> {
    const row = this.tokens.verify(tokenSubject(exportId), token)
      ? await this.prisma.professionalBadgeExport.findFirst({
          where: { id: exportId, status: 'pending', badge: { deletedAt: null } },
          include: { badge: true },
        })
      : null;
    if (!row) throw new NotFoundException({ code: ERROR_CODES.CAREER_EXPORT_NOT_FOUND });
    const { badge } = row;
    const images: BadgeRenderData['images'] = {};
    for (const slot of Object.keys(IMAGE_COLUMN) as BadgeImageSlot[]) {
      const key = badge[IMAGE_COLUMN[slot]];
      if (!key) continue;
      const type = key.endsWith('.png') ? 'image/png' : 'image/jpeg';
      images[slot] = `data:${type};base64,${(await this.storage.read(key)).toString('base64')}`;
    }
    return {
      language: badge.language,
      format: row.format === 'a4' ? 'a4' : 'card',
      templateKey: (BADGE_TEMPLATES as readonly string[]).includes(badge.templateKey)
        ? (badge.templateKey as BadgeTemplate)
        : DEFAULT_BADGE_TEMPLATE,
      content: readBadgeContent(badge.content),
      images,
      verificationUrl: `${this.siteUrl}/verify/badge/${badge.verificationToken}`,
    };
  }

  /**
   * Page publique du code QR. Un badge supprimé ou jamais exporté (donc jamais imprimé
   * légitimement) est inconnu : un aperçu recopié ne peut pas être « vérifié ».
   */
  async verify(token: string): Promise<BadgeVerification> {
    const badge = await this.findIssued(token);
    const content = readBadgeContent(badge.content);
    const status = badge.revokedAt
      ? 'revoked'
      : content.validUntil && content.validUntil < todayUtc()
        ? 'expired'
        : 'valid';
    return {
      status,
      holderName: content.holder.fullName,
      jobTitle: content.holder.jobTitle,
      companyName: content.company.name,
      category: content.category,
      validUntil: content.validUntil,
      issuedAt: badge.issuedAt.toISOString(),
      revokedAt: badge.revokedAt?.toISOString() ?? null,
      hasPhoto: this.showsPhoto(badge),
    };
  }

  async verificationPhoto(token: string): Promise<Buffer> {
    const badge = await this.findIssued(token);
    if (!this.showsPhoto(badge)) {
      throw new NotFoundException({ code: ERROR_CODES.BADGE_IMAGE_NOT_FOUND });
    }
    return this.storage.read(badge.photoStorageKey as string);
  }

  private showsPhoto(badge: ProfessionalBadge): boolean {
    return (
      !badge.revokedAt &&
      badge.photoStorageKey !== null &&
      readBadgeContent(badge.content).showPhotoOnVerification
    );
  }

  private async findIssued(token: string): Promise<ProfessionalBadge & { issuedAt: Date }> {
    const badge = await this.prisma.professionalBadge.findFirst({
      where: { verificationToken: token, deletedAt: null },
      include: {
        exports: {
          where: { status: 'ready' },
          orderBy: { completedAt: 'asc' },
          take: 1,
          select: { completedAt: true, createdAt: true },
        },
      },
    });
    const first = badge?.exports[0];
    if (!badge || !first) throw new NotFoundException({ code: ERROR_CODES.BADGE_NOT_FOUND });
    return { ...badge, issuedAt: first.completedAt ?? first.createdAt };
  }

  private async render(
    userId: string,
    row: ProfessionalBadgeExport,
  ): Promise<ProfessionalBadgeExport> {
    let storageKey: string | null = null;
    try {
      const badge = await this.prisma.professionalBadge.findUniqueOrThrow({
        where: { id: row.badgeId },
        select: { language: true },
      });
      const url = `${this.renderBaseUrl}/${badge.language}/print/badge-exports/${row.id}?token=${encodeURIComponent(this.tokens.issue(tokenSubject(row.id)))}`;
      const pdf = await this.renderer.render(url);
      storageKey = `badges/${userId}/exports/${row.id}.pdf`;
      await this.storage.put(
        storageKey,
        pdf,
        'application/pdf',
        createHash('sha256').update(pdf).digest('base64'),
      );
      const key = storageKey;
      return await this.prisma.$transaction(async (tx) => {
        // Badge supprimé pendant l'impression : le PDF ne doit pas survivre à l'effacement.
        await this.lock(tx, userId, row.badgeId);
        return tx.professionalBadgeExport.update({
          where: { id: row.id },
          data: {
            status: 'ready',
            storageKey: key,
            sizeBytes: pdf.length,
            completedAt: new Date(),
          },
        });
      });
    } catch (error) {
      if (storageKey) await this.discard(storageKey);
      this.logger.error(`Badge ${row.badgeId}, export ${row.id} : ${(error as Error).message}`);
      return this.prisma.professionalBadgeExport.update({
        where: { id: row.id },
        data: { status: 'failed', failureReason: (error as Error).message.slice(0, 120) },
      });
    }
  }

  /** Paiement couvrant un export : période en cours, ou dernier paiement sans export abouti. */
  private async coveringPass(tx: Tx, badgeId: string): Promise<{ id: string } | null> {
    const latest = await tx.professionalBadgePass.findFirst({
      where: { badgeId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, validUntil: true, exports: { where: { status: 'ready' }, take: 1 } },
    });
    if (!latest) return null;
    return latest.validUntil > new Date() || latest.exports.length === 0 ? latest : null;
  }

  private async charge(tx: Tx, userId: string, badgeId: string, idempotencyKey: string) {
    const cost = await this.settings.requireCost('doc_badge', tx).catch(() => {
      throw new ServiceUnavailableException({ code: ERROR_CODES.CAREER_EXPORT_PRICE_MISSING });
    });
    const windowDays = await this.settings
      .require('studio_reexport_window_days', tx)
      .then((value) => value.toNumber())
      .catch(() => 0);
    const passId = uuidv7();
    const consumed = await this.credits.consume(tx, {
      userId,
      service: 'doc_badge',
      credits: cost,
      idempotencyKey: `professional-badge:${badgeId}:${idempotencyKey}`,
      referenceType: 'professional_badge_pass',
      referenceId: passId,
    });
    const now = Date.now();
    await tx.professionalBadgePass.create({
      data: {
        id: passId,
        badgeId,
        credits: cost,
        movementId: consumed.movementId,
        valueUsd: consumed.valueUsd,
        createdAt: new Date(now),
        validUntil: new Date(now + windowDays * DAY_MS),
      },
    });
    return passId;
  }

  private findExport(badgeId: string, idempotencyKey: string) {
    return this.prisma.professionalBadgeExport.findUnique({
      where: { badgeId_idempotencyKey: { badgeId, idempotencyKey } },
    });
  }

  private async respond(
    userId: string,
    row: ProfessionalBadgeExport,
  ): Promise<BadgeExportResponse> {
    return { id: row.id, status: row.status, badge: await this.badges.get(userId, row.badgeId) };
  }

  private async lock(
    tx: Tx,
    userId: string,
    id: string,
  ): Promise<{ title: string; revoked_at: Date | null }> {
    const rows = await tx.$queryRaw<{ title: string; revoked_at: Date | null }[]>`
      SELECT "title", "revoked_at" FROM "professional_badges"
      WHERE "id" = ${id}::uuid AND "user_id" = ${userId}::uuid AND "deleted_at" IS NULL
      FOR UPDATE`;
    if (!rows[0]) throw new NotFoundException({ code: ERROR_CODES.BADGE_NOT_FOUND });
    return rows[0];
  }

  private async discard(key: string): Promise<void> {
    await this.storage.remove(key).catch((error: unknown) => {
      this.logger.error(`Objet ${key} non supprimé : ${(error as Error).message}`);
    });
  }
}
