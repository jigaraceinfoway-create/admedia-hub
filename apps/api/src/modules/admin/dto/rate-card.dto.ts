import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { RuleCategory, RuleKind } from '@prisma/client';

/** Money and rule values are decimal strings, never JS numbers (I-7). */
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const RULE_VALUE = /^-?\d{1,10}(\.\d{1,4})?$/;

export class RateRuleInputDto {
  @Matches(/^[a-z]+:[A-Z0-9_]+$/, {
    message: 'code must look like "position:FRONT_PAGE"',
  })
  @MaxLength(80)
  code!: string;

  @IsString()
  @MaxLength(120)
  label!: string;

  @IsEnum(RuleCategory)
  category!: RuleCategory;

  @IsEnum(RuleKind)
  kind!: RuleKind;

  @Matches(RULE_VALUE, { message: 'value must be a decimal string' })
  value!: string;
}

export class ReviseRateCardDto {
  @IsUUID()
  editionId!: string;

  @IsDateString()
  effectiveFrom!: string;

  /** The media owner's official rate. */
  @Matches(MONEY)
  publishedRate!: string;

  /** What the portal pays the partner. Admin/Owner only (I-2). */
  @Matches(MONEY)
  procurementRate!: string;

  /** What the advertiser pays. Drives the pricing engine. */
  @Matches(MONEY)
  sellingRate!: string;

  /**
   * Premium rules for the new version. Omit to carry the current version's
   * rules forward — otherwise a rate change would silently drop every
   * position and colour premium.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => RateRuleInputDto)
  rules?: RateRuleInputDto[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}

export class UpsertTaxRuleDto {
  @Matches(/^tax:[A-Z0-9_]+$/, { message: 'code must look like "tax:CGST"' })
  @MaxLength(40)
  code!: string;

  @IsString()
  @MaxLength(160)
  label!: string;

  @IsEnum(RuleKind)
  kind!: RuleKind;

  @Matches(RULE_VALUE)
  value!: string;

  @IsDateString()
  effectiveFrom!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}
