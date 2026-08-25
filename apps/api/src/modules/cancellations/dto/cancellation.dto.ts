import { IsOptional, IsString, MaxLength } from 'class-validator';

export class QuoteCancellationDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ProcessRefundDto {
  @IsString()
  @MaxLength(200)
  paymentReference!: string;
}
