import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';
import { PrintColour } from '@prisma/client';

/**
 * Money and measurements arrive as decimal STRINGS. Accepting a JSON number
 * would mean the value had already been through a float before validation (I-7).
 */
const DECIMAL = /^\d{1,10}(\.\d{1,4})?$/;

export class PriceLineDto {
  @IsUUID()
  editionId!: string;

  @Matches(DECIMAL, { message: 'widthCm must be a positive decimal string, e.g. "10.5"' })
  widthCm!: string;

  @Matches(DECIMAL, { message: 'heightCm must be a positive decimal string, e.g. "4"' })
  heightCm!: string;

  /** Position code resolved against the edition's rate rules, e.g. "FRONT_PAGE". */
  @IsOptional()
  @Matches(/^[A-Z0-9_]{1,40}$/)
  position?: string;
}

export class CalculatePriceDto {
  // NFR-PERF-01 budgets 2s for up to 20 line items; the cap is enforced here so
  // an unbounded request cannot be used to exhaust the pricing endpoint.
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(20, { message: 'a booking may contain at most 20 line items' })
  @ValidateNested({ each: true })
  @Type(() => PriceLineDto)
  lines!: PriceLineDto[];

  @IsEnum(PrintColour)
  colour!: PrintColour;

  @IsDateString({}, { message: 'publicationDate must be an ISO date, e.g. "2026-09-01"' })
  publicationDate!: string;

  @IsOptional()
  @Matches(DECIMAL)
  creativeFee?: string;
}
