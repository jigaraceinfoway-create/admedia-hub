import { Module } from '@nestjs/common';
import { ReleaseOrdersController } from './release-orders.controller';
import { ReleaseOrdersService } from './release-orders.service';
import { CampaignsModule } from '../campaigns/campaigns.module';

@Module({
  imports: [CampaignsModule],
  controllers: [ReleaseOrdersController],
  providers: [ReleaseOrdersService],
  exports: [ReleaseOrdersService],
})
export class ReleaseOrdersModule {}
