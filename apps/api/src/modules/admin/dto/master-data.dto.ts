import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApprovalType, CommissionModel, TaskTeam, UserRole } from '@prisma/client';

/** Decimals travel as strings end to end — never a JS number (I-7). */
const DECIMAL = /^\d{1,10}(\.\d{1,4})?$/;
const DIMENSION = /^\d{1,6}(\.\d{1,2})?$/;

// ─── Approval thresholds (FR-APR-03, SRS §9.2 open item) ────────────────────

export class ApprovalThresholdInputDto {
  @Matches(DECIMAL, { message: 'minValue must be a decimal string' })
  minValue!: string;

  /** Exclusive upper bound. Null on the highest tier only. */
  @IsOptional()
  @Matches(DECIMAL, { message: 'maxValue must be a decimal string or null' })
  maxValue?: string | null;

  @IsEnum(UserRole)
  approverRole!: UserRole;

  @IsString()
  @MaxLength(160)
  label!: string;
}

export class ReplaceApprovalThresholdsDto {
  @IsEnum(ApprovalType)
  type!: ApprovalType;

  /**
   * The complete tier set for this type. Sent whole rather than row by row:
   * a partial edit can leave a gap, and a gap means a value matches no tier.
   */
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ApprovalThresholdInputDto)
  tiers!: ApprovalThresholdInputDto[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

// ─── Cancellation bands (FR-CAN-01, SRS §9.2 open item) ─────────────────────

export class CancellationBandInputDto {
  @IsInt()
  @Min(0)
  @Max(3650)
  minDaysBefore!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3650)
  maxDaysBefore?: number | null;

  @Matches(DECIMAL, { message: 'percentage must be a decimal string' })
  percentage!: string;
}

export class ReplaceCancellationBandsDto {
  /** Null configures the portal-wide default that partners fall back to. */
  @IsOptional()
  @IsUUID()
  mediaPartnerId?: string | null;

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CancellationBandInputDto)
  bands!: CancellationBandInputDto[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

// ─── Commission rules (FR-COM-01) ───────────────────────────────────────────

export class CommissionSlabInputDto {
  @Matches(/^\d{1,12}(\.\d{1,2})?$/, { message: 'minAmount must be a decimal string' })
  minAmount!: string;

  @IsOptional()
  @Matches(/^\d{1,12}(\.\d{1,2})?$/, { message: 'maxAmount must be a decimal string or null' })
  maxAmount?: string | null;

  @Matches(DECIMAL)
  percentage!: string;
}

export class UpsertCommissionRuleDto {
  @IsUUID()
  mediaPartnerId!: string;

  @IsEnum(CommissionModel)
  model!: CommissionModel;

  /** Percentage or flat amount. Ignored when the model is SLAB. */
  @Matches(DECIMAL)
  value!: string;

  @IsDateString()
  effectiveFrom!: string;

  /** Required when the model is SLAB, rejected otherwise. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CommissionSlabInputDto)
  slabs?: CommissionSlabInputDto[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

// ─── SLA targets (FR-TSK-02, SRS §9.2 open item) ────────────────────────────

export class UpsertSlaTargetDto {
  @Matches(/^[A-Z0-9_]+$/, { message: 'taskType must look like "CREATIVE_DESIGN"' })
  @MaxLength(60)
  taskType!: string;

  @IsEnum(TaskTeam)
  team!: TaskTeam;

  @IsInt()
  @Min(1)
  @Max(8760)
  targetHours!: number;

  /** Fraction of the target at which the task turns amber, e.g. 0.75. */
  @Matches(/^0(\.\d{1,2})?$|^1(\.0{1,2})?$/, {
    message: 'amberAtRatio must be between 0 and 1',
  })
  amberAtRatio!: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

// ─── Portal policies ────────────────────────────────────────────────────────

export class UpsertPortalPolicyDto {
  @Matches(/^[A-Z0-9_]+$/, { message: 'key must look like "CANCELLATION_FEE_PERCENT"' })
  @MaxLength(60)
  key!: string;

  @Matches(DECIMAL)
  value!: string;

  @IsString()
  @MaxLength(160)
  label!: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

// ─── Ad sizes (FR-PRT-03, SRS GAP) ──────────────────────────────────────────

export class UpsertAdSizeDto {
  @Matches(/^[A-Z0-9_]+$/, { message: 'code must look like "QUARTER_PAGE"' })
  @MaxLength(40)
  code!: string;

  @IsString()
  @MaxLength(120)
  label!: string;

  @Matches(DIMENSION, { message: 'widthCm must be a decimal string' })
  widthCm!: string;

  @Matches(DIMENSION, { message: 'heightCm must be a decimal string' })
  heightCm!: string;

  @IsOptional()
  @IsBoolean()
  isFullPage?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

// ─── Page geometry (FR-PRT-03, SRS GAP) ─────────────────────────────────────

export class UpsertPageProfileDto {
  @IsInt()
  @Min(1)
  @Max(24)
  columnsPerPage!: number;

  @Matches(DIMENSION)
  columnWidthCm!: string;

  @Matches(DIMENSION)
  pageHeightCm!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

// ─── Holidays and blocked dates (FR-PRT-05) ─────────────────────────────────

export class UpsertHolidayDto {
  @IsDateString()
  date!: string;

  @IsString()
  @MaxLength(120)
  name!: string;

  /** Blocked dates cannot be booked at all; unblocked ones are informational. */
  @IsOptional()
  @IsBoolean()
  isBlocked?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

// ─── Ad types (FR-PRT-03) ───────────────────────────────────────────────────

export class UpdateAdTypeDto {
  @IsString()
  @MaxLength(120)
  label!: string;

  @IsBoolean()
  isActive!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

// ─── Rate-card Excel import (FR-PRC-04) ─────────────────────────────────────

export class PreviewRateImportDto {
  /**
   * The .xlsx as base64, matching how creative uploads travel. The body limit
   * is derived from MAX_UPLOAD_MB, so a file over the cap fails with 413
   * rather than a truncated parse.
   */
  @Matches(/^[A-Za-z0-9+/]+={0,2}$/, { message: 'content must be base64' })
  contentBase64!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  fileName?: string;
}

export class CommitRateImportDto extends PreviewRateImportDto {
  /**
   * The checksum the preview returned. Without it, a commit could apply a file
   * the admin never saw a report for.
   */
  @Matches(/^[a-f0-9]{16}$/, { message: 'checksum must come from a preview response' })
  checksum!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}
