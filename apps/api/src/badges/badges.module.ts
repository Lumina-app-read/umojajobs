import { Module } from '@nestjs/common';
import { BadgesController } from './badges.controller';
import { BadgesService } from './badges.service';

/** Badges professionnels : carte recto et verso créée par l'utilisateur pour lui-même. */
@Module({
  controllers: [BadgesController],
  providers: [BadgesService],
})
export class BadgesModule {}
