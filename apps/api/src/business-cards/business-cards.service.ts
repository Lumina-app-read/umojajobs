import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  BUSINESS_CARD_LIMITS,
  BUSINESS_CARD_TEMPLATES,
  type BusinessCardResponse,
  type BusinessCardSummary,
  type BusinessCardTemplate,
  type BusinessCardUpdateInput,
  DEFAULT_BUSINESS_CARD_TEMPLATE,
  emptyBusinessCardContent,
  ERROR_CODES,
  type Locale,
} from '@opportinities/shared';
import { uuidv7 } from '../common/uuid-v7';
import { FinancialSettingsService } from '../finance/financial-settings.service';
import { type BusinessCard, type Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InvalidImageError, processImage, type UploadedImage } from '../storage/image-processing';
import { StorageService } from '../storage/storage.service';
import { normalizeBusinessCard, readBusinessCardContent } from './business-card-content';

const isTemplate = (value: string): value is BusinessCardTemplate =>
  (BUSINESS_CARD_TEMPLATES as readonly string[]).includes(value);

function toSummary(row: BusinessCard): BusinessCardSummary {
  const content = readBusinessCardContent(row.content);
  return {
    id: row.id,
    title: row.title,
    templateKey: isTemplate(row.templateKey) ? row.templateKey : DEFAULT_BUSINESS_CARD_TEMPLATE,
    language: row.language,
    personName: content.person.fullName,
    companyName: content.company.name,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

type BaseResponse = Omit<
  BusinessCardResponse,
  'exports' | 'cost' | 'balance' | 'coveredUntil' | 'reexportWindowDays'
>;

function toBase(row: BusinessCard): BaseResponse {
  const key = row.logoStorageKey;
  return {
    ...toSummary(row),
    content: readBusinessCardContent(row.content),
    logo: key ? { version: key.slice(key.lastIndexOf('/') + 1, key.lastIndexOf('.')) } : null,
    version: row.version,
  };
}

/**
 * Cartes de visite de l'utilisateur : création, modification avec version optimiste,
 * suppression, et logo en stockage privé, accessible au seul propriétaire.
 */
@Injectable()
export class BusinessCardsService {
  private readonly logger = new Logger(BusinessCardsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly settings: FinancialSettingsService,
  ) {}

  /** Réponse complète : exports récents, prix en vigueur, solde et période de ré-export. */
  async respond(userId: string, row: BusinessCard): Promise<BusinessCardResponse> {
    const [exports, account, cost, pass, windowDays] = await Promise.all([
      this.prisma.businessCardExport.findMany({
        where: { cardId: row.id },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.creditAccount.findUnique({ where: { userId }, select: { balance: true } }),
      this.settings.requireCost('doc_business_card').catch(() => null),
      this.prisma.businessCardPass.findFirst({
        where: { cardId: row.id },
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

  async list(userId: string): Promise<BusinessCardSummary[]> {
    const rows = await this.prisma.businessCard.findMany({
      where: { userId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: BUSINESS_CARD_LIMITS.cardsMax,
    });
    return rows.map(toSummary);
  }

  async create(userId: string, title: string, language: Locale): Promise<BusinessCardResponse> {
    const count = await this.prisma.businessCard.count({ where: { userId, deletedAt: null } });
    if (count >= BUSINESS_CARD_LIMITS.cardsMax) {
      throw new UnprocessableEntityException({ code: ERROR_CODES.BUSINESS_CARD_LIMIT });
    }
    const row = await this.prisma.businessCard.create({
      data: {
        userId,
        title,
        language,
        templateKey: DEFAULT_BUSINESS_CARD_TEMPLATE,
        content: emptyBusinessCardContent() as unknown as Prisma.InputJsonValue,
      },
    });
    return this.respond(userId, row);
  }

  async get(userId: string, id: string): Promise<BusinessCardResponse> {
    return this.respond(userId, await this.find(userId, id));
  }

  async update(
    userId: string,
    id: string,
    input: BusinessCardUpdateInput,
  ): Promise<BusinessCardResponse> {
    await this.find(userId, id);
    const data: Prisma.BusinessCardUpdateManyMutationInput = { version: { increment: 1 } };
    if (input.title !== undefined) data.title = input.title;
    if (input.language !== undefined) data.language = input.language;
    if (input.templateKey !== undefined) data.templateKey = input.templateKey;
    if (input.content !== undefined) {
      const { content, issues } = normalizeBusinessCard(input.content);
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
    const result = await this.prisma.businessCard.updateMany({
      where: { id, userId, deletedAt: null, version: input.version },
      data,
    });
    if (result.count === 0) {
      throw new ConflictException({ code: ERROR_CODES.BUSINESS_CARD_VERSION_CONFLICT });
    }
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const card = await this.find(userId, id);
    // Les PDF exportés disparaissent avec la carte ; les paiements restent pour la comptabilité.
    const exported = await this.prisma.businessCardExport.findMany({
      where: { cardId: card.id, storageKey: { not: null } },
      select: { storageKey: true },
    });
    await this.prisma.businessCardExport.updateMany({
      where: { cardId: card.id },
      data: { storageKey: null },
    });
    for (const row of exported) await this.discard(row.storageKey);
    await this.prisma.businessCard.update({
      where: { id: card.id },
      data: { deletedAt: new Date(), logoStorageKey: null },
    });
    await this.discard(card.logoStorageKey);
  }

  async uploadLogo(
    userId: string,
    id: string,
    file: UploadedImage | undefined,
  ): Promise<BusinessCardResponse> {
    const card = await this.find(userId, id);
    let processed;
    try {
      processed = await processImage(file, BUSINESS_CARD_LIMITS.logoMaxBytes, {
        mode: 'contain',
        ...BUSINESS_CARD_LIMITS.logo,
      });
    } catch (error) {
      if (error instanceof InvalidImageError) {
        throw new BadRequestException({ code: ERROR_CODES.BADGE_IMAGE_INVALID });
      }
      throw error;
    }
    const key = `business-cards/${userId}/${uuidv7()}.${processed.extension}`;
    await this.storage.put(
      key,
      processed.data,
      processed.contentType,
      createHash('sha256').update(processed.data).digest('base64'),
    );
    const updated = await this.prisma.businessCard.update({
      where: { id: card.id },
      data: { logoStorageKey: key },
    });
    await this.discard(card.logoStorageKey);
    return this.respond(userId, updated);
  }

  async readLogo(userId: string, id: string): Promise<Buffer> {
    const key = (await this.find(userId, id)).logoStorageKey;
    if (!key) throw new NotFoundException({ code: ERROR_CODES.BADGE_IMAGE_NOT_FOUND });
    return this.storage.read(key);
  }

  async removeLogo(userId: string, id: string): Promise<BusinessCardResponse> {
    const card = await this.find(userId, id);
    const updated = await this.prisma.businessCard.update({
      where: { id: card.id },
      data: { logoStorageKey: null },
    });
    await this.discard(card.logoStorageKey);
    return this.respond(userId, updated);
  }

  async find(userId: string, id: string): Promise<BusinessCard> {
    const card = await this.prisma.businessCard.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!card) throw new NotFoundException({ code: ERROR_CODES.BUSINESS_CARD_NOT_FOUND });
    return card;
  }

  private async discard(key: string | null): Promise<void> {
    if (!key) return;
    await this.storage.remove(key).catch((error: unknown) => {
      this.logger.warn(`Objet ${key} non supprimé : ${(error as Error).message}`);
    });
  }
}
