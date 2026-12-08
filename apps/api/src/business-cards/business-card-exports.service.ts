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
  BUSINESS_CARD_DECLARATION_VERSION,
  BUSINESS_CARD_TEMPLATES,
  type BusinessCardExportResponse,
  type BusinessCardPrintFormat,
  type BusinessCardRenderData,
  type BusinessCardTemplate,
  type CareerExportDownloadResponse,
  DEFAULT_BUSINESS_CARD_TEMPLATE,
  ERROR_CODES,
} from '@opportinities/shared';
import { uuidv7 } from '../common/uuid-v7';
import { type EnvironmentVariables } from '../config/env.validation';
import { CreditsService } from '../finance/credits.service';
import { FinancialSettingsService } from '../finance/financial-settings.service';
import { Prisma, type BusinessCardExport } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { safeFileName } from '../storage/pdf-inspection';
import { StorageService } from '../storage/storage.service';
import { PDF_RENDERER, type PdfRenderer } from '../studio/pdf-renderer';
import { RenderTokenService } from '../studio/render-token';
import { readBusinessCardContent } from './business-card-content';
import { BusinessCardsService } from './business-cards.service';

type Tx = Prisma.TransactionClient;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Les jetons d'impression des cartes ont leur propre préfixe : jamais valables ailleurs. */
const tokenSubject = (exportId: string) => `business-card:${exportId}`;

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * Export PDF des cartes de visite (recto et verso, carte seule ou planche A4 de 10).
 * Le paiement suit les règles du Studio : un débit ouvre une période de ré-exports gratuits,
 * un double clic ne débite jamais deux fois, un échec technique ne fait pas payer à nouveau.
 * Chaque export conserve la déclaration d'autorisation acceptée par l'utilisateur.
 */
@Injectable()
export class BusinessCardExportsService {
  private readonly logger = new Logger(BusinessCardExportsService.name);
  private readonly renderBaseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly settings: FinancialSettingsService,
    private readonly credits: CreditsService,
    private readonly cards: BusinessCardsService,
    private readonly tokens: RenderTokenService,
    @Inject(PDF_RENDERER) private readonly renderer: PdfRenderer,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.renderBaseUrl = config.get('STUDIO_RENDER_BASE_URL', { infer: true }).replace(/\/$/, '');
  }

  async export(
    userId: string,
    id: string,
    idempotencyKey: string,
    format: BusinessCardPrintFormat,
  ): Promise<BusinessCardExportResponse> {
    await this.cards.find(userId, id);
    const replay = await this.findExport(id, idempotencyKey);
    if (replay) return this.respond(userId, replay);
    // Rien n'est débité si l'impression est impossible (navigateur non configuré).
    if (!this.renderer.enabled) {
      throw new ServiceUnavailableException({ code: ERROR_CODES.CAREER_EXPORT_FAILED });
    }

    let created: BusinessCardExport;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const locked = await this.lock(tx, userId, id);
        const covering = await this.coveringPass(tx, id);
        const passId = covering?.id ?? (await this.charge(tx, userId, id, idempotencyKey));
        return tx.businessCardExport.create({
          data: {
            cardId: id,
            passId,
            idempotencyKey,
            charged: !covering,
            title: locked.title,
            format,
            declarationVersion: BUSINESS_CARD_DECLARATION_VERSION,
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
    const row = await this.prisma.businessCardExport.findFirst({
      where: { id: exportId, cardId: id, card: { userId, deletedAt: null } },
    });
    if (!row) throw new NotFoundException({ code: ERROR_CODES.CAREER_EXPORT_NOT_FOUND });
    if (row.status !== 'ready' || !row.storageKey) {
      throw new UnprocessableEntityException({ code: ERROR_CODES.CAREER_EXPORT_NOT_READY });
    }
    const signed = await this.storage.signedDownloadUrl(row.storageKey, safeFileName(row.title));
    return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
  }

  /** Données de la page d'impression : jeton signé, export en cours uniquement. */
  async renderData(exportId: string, token: string): Promise<BusinessCardRenderData> {
    const row = this.tokens.verify(tokenSubject(exportId), token)
      ? await this.prisma.businessCardExport.findFirst({
          where: { id: exportId, status: 'pending', card: { deletedAt: null } },
          include: { card: true },
        })
      : null;
    if (!row) throw new NotFoundException({ code: ERROR_CODES.CAREER_EXPORT_NOT_FOUND });
    const { card } = row;
    const key = card.logoStorageKey;
    const logo = key
      ? `data:${key.endsWith('.png') ? 'image/png' : 'image/jpeg'};base64,${(await this.storage.read(key)).toString('base64')}`
      : null;
    return {
      language: card.language,
      format: row.format === 'a4' ? 'a4' : 'card',
      templateKey: (BUSINESS_CARD_TEMPLATES as readonly string[]).includes(card.templateKey)
        ? (card.templateKey as BusinessCardTemplate)
        : DEFAULT_BUSINESS_CARD_TEMPLATE,
      content: readBusinessCardContent(card.content),
      logo,
    };
  }

  private async render(userId: string, row: BusinessCardExport): Promise<BusinessCardExport> {
    let storageKey: string | null = null;
    try {
      const card = await this.prisma.businessCard.findUniqueOrThrow({
        where: { id: row.cardId },
        select: { language: true },
      });
      const url = `${this.renderBaseUrl}/${card.language}/print/business-card-exports/${row.id}?token=${encodeURIComponent(this.tokens.issue(tokenSubject(row.id)))}`;
      const pdf = await this.renderer.render(url);
      storageKey = `business-cards/${userId}/exports/${row.id}.pdf`;
      await this.storage.put(
        storageKey,
        pdf,
        'application/pdf',
        createHash('sha256').update(pdf).digest('base64'),
      );
      const key = storageKey;
      return await this.prisma.$transaction(async (tx) => {
        // Carte supprimée pendant l'impression : le PDF ne doit pas survivre à l'effacement.
        await this.lock(tx, userId, row.cardId);
        return tx.businessCardExport.update({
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
      this.logger.error(`Carte ${row.cardId}, export ${row.id} : ${(error as Error).message}`);
      return this.prisma.businessCardExport.update({
        where: { id: row.id },
        data: { status: 'failed', failureReason: (error as Error).message.slice(0, 120) },
      });
    }
  }

  /** Paiement couvrant un export : période en cours, ou dernier paiement sans export abouti. */
  private async coveringPass(tx: Tx, cardId: string): Promise<{ id: string } | null> {
    const latest = await tx.businessCardPass.findFirst({
      where: { cardId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, validUntil: true, exports: { where: { status: 'ready' }, take: 1 } },
    });
    if (!latest) return null;
    return latest.validUntil > new Date() || latest.exports.length === 0 ? latest : null;
  }

  private async charge(tx: Tx, userId: string, cardId: string, idempotencyKey: string) {
    const cost = await this.settings.requireCost('doc_business_card', tx).catch(() => {
      throw new ServiceUnavailableException({ code: ERROR_CODES.CAREER_EXPORT_PRICE_MISSING });
    });
    const windowDays = await this.settings
      .require('studio_reexport_window_days', tx)
      .then((value) => value.toNumber())
      .catch(() => 0);
    const passId = uuidv7();
    const consumed = await this.credits.consume(tx, {
      userId,
      service: 'doc_business_card',
      credits: cost,
      idempotencyKey: `business-card:${cardId}:${idempotencyKey}`,
      referenceType: 'business_card_pass',
      referenceId: passId,
    });
    const now = Date.now();
    await tx.businessCardPass.create({
      data: {
        id: passId,
        cardId,
        credits: cost,
        movementId: consumed.movementId,
        valueUsd: consumed.valueUsd,
        createdAt: new Date(now),
        validUntil: new Date(now + windowDays * DAY_MS),
      },
    });
    return passId;
  }

  private findExport(cardId: string, idempotencyKey: string) {
    return this.prisma.businessCardExport.findUnique({
      where: { cardId_idempotencyKey: { cardId, idempotencyKey } },
    });
  }

  private async respond(
    userId: string,
    row: BusinessCardExport,
  ): Promise<BusinessCardExportResponse> {
    return { id: row.id, status: row.status, card: await this.cards.get(userId, row.cardId) };
  }

  private async lock(tx: Tx, userId: string, id: string): Promise<{ title: string }> {
    const rows = await tx.$queryRaw<{ title: string }[]>`
      SELECT "title" FROM "business_cards"
      WHERE "id" = ${id}::uuid AND "user_id" = ${userId}::uuid AND "deleted_at" IS NULL
      FOR UPDATE`;
    if (!rows[0]) throw new NotFoundException({ code: ERROR_CODES.BUSINESS_CARD_NOT_FOUND });
    return rows[0];
  }

  private async discard(key: string): Promise<void> {
    await this.storage.remove(key).catch((error: unknown) => {
      this.logger.error(`Objet ${key} non supprimé : ${(error as Error).message}`);
    });
  }
}
