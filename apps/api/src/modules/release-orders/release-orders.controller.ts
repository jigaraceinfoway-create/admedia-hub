import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Principal } from '../../common/principal';
import { ReleaseOrdersService } from './release-orders.service';
import { AcceptReleaseOrderDto, GenerateReleaseOrderDto } from './dto/release-order.dto';

@Controller()
export class ReleaseOrdersController {
  constructor(private readonly releaseOrders: ReleaseOrdersService) {}

  @Roles('PORTAL_ADMIN', 'PORTAL_OWNER', 'SALES_EXECUTIVE')
  @Post('bookings/:id/release-order')
  async generate(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body() dto: GenerateReleaseOrderDto,
  ) {
    return this.releaseOrders.generate(principal, bookingId, dto.specialInstructions);
  }

  /** Partner portal queue — returns only this partner's orders (US-MPT-03). */
  @Get('partner/orders')
  async partnerOrders(@CurrentUser() principal: Principal) {
    return this.releaseOrders.listForPartner(principal);
  }

  @Roles('PARTNER_OPERATOR', 'PORTAL_ADMIN')
  @Post('partner/orders/:id/confirm')
  async confirm(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptReleaseOrderDto,
  ) {
    return this.releaseOrders.accept(principal, id, dto);
  }
}
