import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AppConfig } from '../../config/app-config';
import { InvalidWebhookSignatureError } from './payments.errors';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Principal } from '../../common/principal';
import { PaymentsService } from './payments.service';
import { CapturePaymentDto, GatewayWebhookDto } from './dto/payment.dto';

@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly config: AppConfig,
  ) {}

  @Roles('ADVERTISER_ADMIN', 'ADVERTISER_USER', 'FINANCE', 'PORTAL_ADMIN')
  @Post('bookings/:id/payments')
  async capture(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body() dto: CapturePaymentDto,
  ) {
    return this.payments.capture(principal, bookingId, dto);
  }

  @Get('bookings/:id/payments')
  async list(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) bookingId: string,
  ) {
    return this.payments.listForBooking(principal, bookingId);
  }

  /**
   * Gateway callback. Public because the gateway has no bearer token — its
   * authenticity comes from the signature, which the service verifies.
   */
  @Public()
  @Post('payments/webhook')
  async webhook(
    @Req() request: RawBodyRequest<Request>,
    @Body() dto: GatewayWebhookDto,
    @Headers('x-signature') signature?: string,
  ) {
    const secret = this.config.env.PAYMENT_WEBHOOK_SECRET;
    if (!secret) {
      // Refuse rather than accept unsigned callbacks. An unauthenticated public
      // endpoint that mutates payment state must never be the default.
      throw new InvalidWebhookSignatureError();
    }

    // Verify against the RAW received bytes, never a re-serialised DTO: the
    // gateway signed what it sent, and JSON.stringify of the parsed object can
    // differ in key order or formatting.
    const raw = request.rawBody;
    if (!raw) throw new InvalidWebhookSignatureError();

    this.payments.verifySignature(raw.toString('utf8'), signature ?? '', secret);
    return this.payments.handleWebhook(dto);
  }
}
