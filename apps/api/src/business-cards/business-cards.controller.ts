import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  BUSINESS_CARD_LIMITS,
  BUSINESS_CARD_PRINT_FORMATS,
  BUSINESS_CARD_TEMPLATES,
  type BusinessCardContent,
  type BusinessCardCreateInput,
  type BusinessCardExportInput,
  type BusinessCardExportResponse,
  type BusinessCardPrintFormat,
  type BusinessCardRenderData,
  type BusinessCardResponse,
  type BusinessCardSummary,
  type BusinessCardTemplate,
  type BusinessCardUpdateInput,
  type CareerExportDownloadResponse,
  type Locale,
  SUPPORTED_LOCALES,
} from '@opportinities/shared';
import { Transform } from 'class-transformer';
import {
  Equals,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
} from 'class-validator';
import { type AuthContext } from '../auth/auth-context';
import { CurrentAuth, Public } from '../security/decorators';
import { type UploadedImage } from '../storage/image-processing';
import { BusinessCardExportsService } from './business-card-exports.service';
import { BusinessCardsService } from './business-cards.service';

const HOUR = 60 * 60 * 1000;
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

class CreateBusinessCardDto implements BusinessCardCreateInput {
  @ApiProperty({ example: 'Carte Awa Diallo' })
  @Transform(trim)
  @IsString()
  @Length(1, BUSINESS_CARD_LIMITS.titleMax)
  title!: string;

  @ApiPropertyOptional({ enum: SUPPORTED_LOCALES })
  @IsOptional()
  @IsIn(SUPPORTED_LOCALES)
  language?: Locale;
}

class UpdateBusinessCardDto implements BusinessCardUpdateInput {
  @ApiProperty()
  @IsInt()
  @Min(1)
  version!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, BUSINESS_CARD_LIMITS.titleMax)
  title?: string;

  @ApiPropertyOptional({ enum: SUPPORTED_LOCALES })
  @IsOptional()
  @IsIn(SUPPORTED_LOCALES)
  language?: Locale;

  @ApiPropertyOptional({ enum: BUSINESS_CARD_TEMPLATES })
  @IsOptional()
  @IsIn(BUSINESS_CARD_TEMPLATES)
  templateKey?: BusinessCardTemplate;

  @ApiPropertyOptional({ description: 'Contenu complet, contrôlé champ par champ.' })
  @IsOptional()
  @IsObject()
  content?: BusinessCardContent;
}

class BusinessCardIdDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;
}

class BusinessCardExportIdDto extends BusinessCardIdDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  exportId!: string;
}

class ExportIdDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  exportId!: string;
}

class RenderTokenDto {
  @ApiProperty()
  @IsString()
  @Length(10, 200)
  token!: string;
}

class ExportBusinessCardDto implements BusinessCardExportInput {
  @ApiProperty({ format: 'uuid', description: 'Identifiant aléatoire généré par le navigateur.' })
  @IsUUID()
  idempotencyKey!: string;

  @ApiProperty({
    enum: BUSINESS_CARD_PRINT_FORMATS,
    description: 'Carte seule (recto, verso) ou planche A4 de 10 cartes.',
  })
  @IsIn(BUSINESS_CARD_PRINT_FORMATS)
  format!: BusinessCardPrintFormat;

  @ApiProperty({
    description: "L'utilisateur certifie être autorisé à utiliser le nom et le logo de la société.",
    enum: [true],
  })
  @Equals(true)
  declarationAccepted!: true;
}

/** Cartes de visite de l'utilisateur connecté. */
@ApiTags('business-cards')
@Controller('me/business-cards')
export class BusinessCardsController {
  constructor(
    private readonly cards: BusinessCardsService,
    private readonly exports: BusinessCardExportsService,
  ) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext): Promise<BusinessCardSummary[]> {
    return this.cards.list(auth.user.id);
  }

  @Post()
  @Throttle({ default: { limit: 30, ttl: HOUR } })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CreateBusinessCardDto,
  ): Promise<BusinessCardResponse> {
    return this.cards.create(auth.user.id, body.title, body.language ?? auth.user.locale);
  }

  @Get(':id')
  get(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BusinessCardIdDto,
  ): Promise<BusinessCardResponse> {
    return this.cards.get(auth.user.id, params.id);
  }

  @Patch(':id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BusinessCardIdDto,
    @Body() body: UpdateBusinessCardDto,
  ): Promise<BusinessCardResponse> {
    return this.cards.update(auth.user.id, params.id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentAuth() auth: AuthContext, @Param() params: BusinessCardIdDto): Promise<void> {
    return this.cards.remove(auth.user.id, params.id);
  }

  /** Logo : image vérifiée, ré-encodée en PNG (transparence conservée), stockée en privé. */
  @Post(':id/logo')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: HOUR } })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: BUSINESS_CARD_LIMITS.logoMaxBytes, files: 1, fields: 0 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  uploadLogo(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BusinessCardIdDto,
    @UploadedFile() file: UploadedImage | undefined,
  ): Promise<BusinessCardResponse> {
    return this.cards.uploadLogo(auth.user.id, params.id, file);
  }

  @Get(':id/logo')
  @Header('Content-Type', 'image/png')
  @Header('Cache-Control', 'private, max-age=86400')
  async logo(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BusinessCardIdDto,
  ): Promise<StreamableFile> {
    return new StreamableFile(await this.cards.readLogo(auth.user.id, params.id));
  }

  @Delete(':id/logo')
  removeLogo(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BusinessCardIdDto,
  ): Promise<BusinessCardResponse> {
    return this.cards.removeLogo(auth.user.id, params.id);
  }

  /**
   * Export PDF (recto et verso) : déclaration d'autorisation obligatoire, crédits débités sauf
   * pendant une période de ré-export gratuit.
   */
  @Post(':id/exports')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  export(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BusinessCardIdDto,
    @Body() body: ExportBusinessCardDto,
  ): Promise<BusinessCardExportResponse> {
    return this.exports.export(auth.user.id, params.id, body.idempotencyKey, body.format);
  }

  @Get(':id/exports/:exportId/download')
  @ApiOkResponse({ description: 'Lien signé de courte durée vers le PDF.' })
  download(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BusinessCardExportIdDto,
  ): Promise<CareerExportDownloadResponse> {
    return this.exports.download(auth.user.id, params.id, params.exportId);
  }
}

/**
 * Page d'impression d'une carte, lue par le Chromium de l'API : aucune session, accès réservé au
 * jeton signé, propre à l'export et valable deux minutes.
 */
@ApiTags('business-cards')
@Controller('internal/business-card-exports')
export class BusinessCardRenderController {
  constructor(private readonly exports: BusinessCardExportsService) {}

  @Public()
  @Get(':exportId/render-data')
  renderData(
    @Param() params: ExportIdDto,
    @Query() query: RenderTokenDto,
  ): Promise<BusinessCardRenderData> {
    return this.exports.renderData(params.exportId, query.token);
  }
}
