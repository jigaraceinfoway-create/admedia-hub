import { Module } from '@nestjs/common';
import { StatusEngineService } from './status-engine.service';
import { BookingsService } from './bookings.service';
import { BookingsController } from './bookings.controller';
import { PricingModule } from '../pricing/pricing.module';

@Module({
  // TasksModule is @Global; the status engine depends on TasksService to spawn
  // follow-up work inside its own transaction (FR-TSK-01).
  imports: [PricingModule],
  controllers: [BookingsController],
  providers: [StatusEngineService, BookingsService],
  exports: [StatusEngineService, BookingsService],
})
export class CampaignsModule {}
