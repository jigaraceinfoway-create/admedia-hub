import { Module } from '@nestjs/common';
import { CancellationsController } from './cancellations.controller';
import { CancellationsService } from './cancellations.service';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { ApprovalsModule } from '../approvals/approvals.module';

@Module({
  imports: [CampaignsModule, ApprovalsModule],
  controllers: [CancellationsController],
  providers: [CancellationsService],
  exports: [CancellationsService],
})
export class CancellationsModule {}
