import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { RateAdminService } from './rate-admin.service';
import { MasterDataService } from './master-data.service';
import { RateImportService } from './rate-import.service';

@Module({
  controllers: [AdminController],
  providers: [RateAdminService, MasterDataService, RateImportService],
  exports: [RateAdminService, MasterDataService, RateImportService],
})
export class AdminModule {}
