import { IsEnum, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { ApprovalType } from '@prisma/client';

export class RequestApprovalDto {
  @IsEnum(ApprovalType)
  type!: ApprovalType;

  @IsUUID()
  bookingId!: string;

  /** Percent or amount, depending on type. Decimal string — never a number (I-7). */
  @Matches(/^\d{1,10}(\.\d{1,4})?$/)
  value!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

export class DecideApprovalDto {
  @IsEnum(['APPROVED', 'REJECTED'] as const, {
    message: 'decision must be APPROVED or REJECTED',
  })
  decision!: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}
