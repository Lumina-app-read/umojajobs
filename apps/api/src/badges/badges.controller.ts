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
  Res,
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
  BADGE_IMAGE_SLOTS,
  BADGE_LIMITS,
  BADGE_TEMPLATES,
  type BadgeContent,
  type BadgeCreateInput,
  type BadgeImageSlot,
  type BadgeResponse,
  type BadgeSummary,
  type BadgeTemplate,
  type BadgeUpdateInput,
  type Locale,
  SUPPORTED_LOCALES,
} from '@opportinities/shared';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Min } from 'class-validator';
import { type Response } from 'express';
import { type AuthContext } from '../auth/auth-context';
import { CurrentAuth } from '../security/decorators';
import { type UploadedImage } from '../storage/image-processing';
import { BadgesService } from './badges.service';

const HOUR = 60 * 60 * 1000;
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

class CreateBadgeDto implements BadgeCreateInput {
  @ApiProperty({ example: 'Badge Logistique Ouest' })
  @Transform(trim)
  @IsString()
  @Length(1, BADGE_LIMITS.titleMax)
  title!: string;

  @ApiPropertyOptional({ enum: SUPPORTED_LOCALES, description: 'Langue des mentions du badge.' })
  @IsOptional()
  @IsIn(SUPPORTED_LOCALES)
  language?: Locale;
}

class UpdateBadgeDto implements BadgeUpdateInput {
  @ApiProperty({ description: 'Version lue : une modification concurrente est refusée.' })
  @IsInt()
  @Min(1)
  version!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, BADGE_LIMITS.titleMax)
  title?: string;

  @ApiPropertyOptional({ enum: SUPPORTED_LOCALES })
  @IsOptional()
  @IsIn(SUPPORTED_LOCALES)
  language?: Locale;

  @ApiPropertyOptional({ enum: BADGE_TEMPLATES })
  @IsOptional()
  @IsIn(BADGE_TEMPLATES)
  templateKey?: BadgeTemplate;

  @ApiPropertyOptional({ description: 'Contenu complet du badge, contrôlé champ par champ.' })
  @IsOptional()
  @IsObject()
  content?: BadgeContent;
}

class BadgeIdDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;
}

class BadgeImageDto extends BadgeIdDto {
  @ApiProperty({ enum: BADGE_IMAGE_SLOTS })
  @IsIn(BADGE_IMAGE_SLOTS)
  slot!: BadgeImageSlot;
}

/** Badges professionnels de l'utilisateur connecté. */
@ApiTags('badges')
@Controller('me/badges')
export class BadgesController {
  constructor(private readonly badges: BadgesService) {}

  @Get()
  @ApiOkResponse({ description: 'Badges, du plus récemment modifié au plus ancien.' })
  list(@CurrentAuth() auth: AuthContext): Promise<BadgeSummary[]> {
    return this.badges.list(auth.user.id);
  }

  @Post()
  @Throttle({ default: { limit: 30, ttl: HOUR } })
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateBadgeDto): Promise<BadgeResponse> {
    return this.badges.create(auth.user.id, body.title, body.language ?? auth.user.locale);
  }

  @Get(':id')
  get(@CurrentAuth() auth: AuthContext, @Param() params: BadgeIdDto): Promise<BadgeResponse> {
    return this.badges.get(auth.user.id, params.id);
  }

  @Patch(':id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BadgeIdDto,
    @Body() body: UpdateBadgeDto,
  ): Promise<BadgeResponse> {
    return this.badges.update(auth.user.id, params.id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentAuth() auth: AuthContext, @Param() params: BadgeIdDto): Promise<void> {
    return this.badges.remove(auth.user.id, params.id);
  }

  /** Photo ou logo : image vérifiée, ré-encodée sans métadonnées et stockée en privé. */
  @Post(':id/images/:slot')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: HOUR } })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: BADGE_LIMITS.imageMaxBytes, files: 1, fields: 0 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary', description: 'JPEG, PNG ou WebP.' } },
    },
  })
  uploadImage(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BadgeImageDto,
    @UploadedFile() file: UploadedImage | undefined,
  ): Promise<BadgeResponse> {
    return this.badges.uploadImage(auth.user.id, params.id, params.slot, file);
  }

  /** Image pour l'aperçu, réservée au propriétaire. */
  @Get(':id/images/:slot')
  @Header('Cache-Control', 'private, max-age=86400')
  async image(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BadgeImageDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { data, contentType } = await this.badges.readImage(auth.user.id, params.id, params.slot);
    res.setHeader('Content-Type', contentType);
    return new StreamableFile(data);
  }

  @Delete(':id/images/:slot')
  removeImage(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BadgeImageDto,
  ): Promise<BadgeResponse> {
    return this.badges.removeImage(auth.user.id, params.id, params.slot);
  }
}
