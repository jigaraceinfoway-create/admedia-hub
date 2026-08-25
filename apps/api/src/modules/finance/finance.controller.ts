import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Principal } from '../../common/principal';
import { FinanceService } from './finance.service';
import { RunSettlementDto } from './dto/finance.dto';

@Controller()
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Roles('FINANCE', 'PORTAL_ADMIN', 'PORTAL_OWNER')
  @Post('bookings/:id/invoice')
  async issueInvoice(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) bookingId: string,
  ) {
    return this.finance.issueInvoice(principal, bookingId);
  }

  /** Advertiser receivable ledger; scoped so advertisers see only their own. */
  @Get('invoices')
  async invoices(@CurrentUser() principal: Principal) {
    return this.finance.listInvoices(principal);
  }

  @Roles('FINANCE', 'PORTAL_ADMIN', 'PORTAL_OWNER')
  @Post('bookings/:id/commission')
  async commission(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) bookingId: string,
  ) {
    return this.finance.computeForBooking(principal, bookingId);
  }

  /** Commission configuration is Owner-only (§4.25.2 "Manage Commission"). */
  @Roles('FINANCE', 'PORTAL_OWNER')
  @Post('settlements/run')
  async runSettlement(@CurrentUser() principal: Principal, @Body() dto: RunSettlementDto) {
    return this.finance.runSettlement(
      principal,
      dto.mediaPartnerId,
      dto.periodStart,
      dto.periodEnd,
    );
  }
}
