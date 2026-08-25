import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Principal } from '../../common/principal';
import { CancellationsService } from './cancellations.service';
import { ProcessRefundDto, QuoteCancellationDto } from './dto/cancellation.dto';

@Controller()
export class CancellationsController {
  constructor(private readonly cancellations: CancellationsService) {}

  /** What would cancelling cost? Read-only, so an advertiser can decide first. */
  @Get('bookings/:id/cancellation-quote')
  async quote(@CurrentUser() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.cancellations.quote(principal, id);
  }

  @Roles('ADVERTISER_ADMIN', 'ADVERTISER_USER', 'PORTAL_ADMIN', 'SALES_EXECUTIVE')
  @Post('bookings/:id/cancel')
  async cancel(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: QuoteCancellationDto,
  ) {
    return this.cancellations.cancel(principal, id, dto.reason);
  }

  @Get('bookings/:id/refunds')
  async list(@CurrentUser() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.cancellations.listForBooking(principal, id);
  }

  /** Only Finance and the Owner move money (§4.25.2). */
  @Roles('FINANCE', 'PORTAL_OWNER')
  @Post('refunds/:id/process')
  async process(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProcessRefundDto,
  ) {
    return this.cancellations.process(principal, id, dto.paymentReference);
  }
}
