import { Module } from '@nestjs/common';
import { BusinessCardsController } from './business-cards.controller';
import { BusinessCardsService } from './business-cards.service';

/** Cartes de visite professionnelles : recto et verso, logo, code QR (fiche contact ou site). */
@Module({
  controllers: [BusinessCardsController],
  providers: [BusinessCardsService],
})
export class BusinessCardsModule {}
