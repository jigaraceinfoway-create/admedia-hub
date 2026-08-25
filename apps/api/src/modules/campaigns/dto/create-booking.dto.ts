import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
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
import { AdTypeCode, PrintColour } from '@prisma/client';

const DECIMAL = /^\d{1,10}(\.\d{1,4})?$/;

export class BookingLineDto {
  @IsUUID()
  editionId!: string;

  @Matches(DECIMAL)
  widthCm!: string;

  @Matches(DECIMAL)
  heightCm!: string;

  @IsOptional()
  @Matches(/^[A-Z0-9_]{1,40}$/)
  position?: string;
}

export class CreateBookingDto {
  @IsUUID()
  campaignId!: string;

  @IsEnum(AdTypeCode)
  adType!: AdTypeCode;

  @IsEnum(PrintColour)
  colour!: PrintColour;

  @IsDateString()
  publicationDate!: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => BookingLineDto)
  lines!: BookingLineDto[];

  @IsOptional()
  @Matches(DECIMAL)
  creativeFee?: string;
}

export class TransitionBookingDto {
  @IsString()
  @MaxLength(60)
  to!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}
