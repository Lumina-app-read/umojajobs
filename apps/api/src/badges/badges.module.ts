import { Module } from '@nestjs/common';
import { FinanceModule } from '../finance/finance.module';
import { StudioModule } from '../studio/studio.module';
import { BadgeExportsService } from './badge-exports.service';
import {
  BadgeRenderController,
  BadgesController,
  BadgeVerificationController,
} from './badges.controller';
import { BadgesService } from './badges.service';

/**
 * Badges professionnels : carte recto et verso créée par l'utilisateur pour lui-même, export PDF
 * payé en crédits (navigateur d'impression du Studio) et page publique de vérification.
 */
@Module({
  imports: [FinanceModule, StudioModule],
  controllers: [BadgesController, BadgeRenderController, BadgeVerificationController],
  providers: [BadgesService, BadgeExportsService],
})
export class BadgesModule {}
