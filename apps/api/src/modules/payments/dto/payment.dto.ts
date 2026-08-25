import { IsEnum, IsObject, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PaymentMethod } from '@prisma/client';

export class CapturePaymentDto {
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @Matches(/^\d{1,12}(\.\d{1,2})?$/, { message: 'amount must be a decimal string' })
  amount!: string;

  /**
   * Caller-supplied idempotency key (FR-PAY-02, I-8). Required, not optional —
   * an optional key means the unsafe path is the default.
   */
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  idempotencyKey!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  gatewayReference?: string;
}

export class GatewayWebhookDto {
  @IsString()
  @MaxLength(40)
  gateway!: string;

  /** Gateway's own event id — the deduplication key for replays. */
  @IsString()
  @MaxLength(200)
  eventId!: string;

  @IsString()
  @MaxLength(80)
  eventType!: string;

  @IsObject()
  payload!: Record<string, unknown>;
}
