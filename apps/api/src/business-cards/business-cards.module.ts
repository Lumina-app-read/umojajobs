import { Module } from '@nestjs/common';
import { FinanceModule } from '../finance/finance.module';
import { StudioModule } from '../studio/studio.module';
import { BusinessCardExportsService } from './business-card-exports.service';
import { BusinessCardRenderController, BusinessCardsController } from './business-cards.controller';
import { BusinessCardsService } from './business-cards.service';

/**
 * Cartes de visite professionnelles : recto et verso, logo, code QR (fiche contact ou site),
 * export PDF payé en crédits (navigateur d'impression du Studio), carte seule ou planche A4.
 */
@Module({
  imports: [FinanceModule, StudioModule],
  controllers: [BusinessCardsController, BusinessCardRenderController],
  providers: [BusinessCardsService, BusinessCardExportsService],
})
export class BusinessCardsModule {}
