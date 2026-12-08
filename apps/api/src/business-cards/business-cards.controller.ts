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
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  BUSINESS_CARD_LIMITS,
  BUSINESS_CARD_TEMPLATES,
  type BusinessCardContent,
  type BusinessCardCreateInput,
  type BusinessCardResponse,
  type BusinessCardSummary,
  type BusinessCardTemplate,
  type BusinessCardUpdateInput,
  type Locale,
  SUPPORTED_LOCALES,
} from '@opportinities/shared';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Min } from 'class-validator';
import { type AuthContext } from '../auth/auth-context';
import { CurrentAuth } from '../security/decorators';
import { type UploadedImage } from '../storage/image-processing';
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

/** Cartes de visite de l'utilisateur connecté. */
@ApiTags('business-cards')
@Controller('me/business-cards')
export class BusinessCardsController {
  constructor(private readonly cards: BusinessCardsService) {}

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
}
