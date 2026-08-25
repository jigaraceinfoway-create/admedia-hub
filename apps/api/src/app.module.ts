import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from './config/config.module';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './health/health.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { IdentityModule } from './modules/identity/identity.module';
import { CreativesModule } from './modules/creatives/creatives.module';
import { ApprovalsModule } from './modules/approvals/approvals.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ReleaseOrdersModule } from './modules/release-orders/release-orders.module';
import { FinanceModule } from './modules/finance/finance.module';
import { ReportingModule } from './modules/reporting/reporting.module';
import { StorageModule } from './modules/storage/storage.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { CancellationsModule } from './modules/cancellations/cancellations.module';
import { ClientConfigModule } from './modules/config/client-config.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { AdminModule } from './modules/admin/admin.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    StorageModule,
    InventoryModule,
    NotificationsModule,
    TasksModule,
    IdentityModule,
    HealthModule,
    CatalogModule,
    PricingModule,
    CampaignsModule,
    CreativesModule,
    ApprovalsModule,
    PaymentsModule,
    ReleaseOrdersModule,
    FinanceModule,
    ReportingModule,
    DocumentsModule,
    CancellationsModule,
    ClientConfigModule,
    AdminModule,
  ],
  // Registered globally so a new endpoint is authenticated by default. Opting
  // out requires an explicit @Public(), which is visible in review — the
  // opposite default would make an unprotected endpoint the silent case.
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
