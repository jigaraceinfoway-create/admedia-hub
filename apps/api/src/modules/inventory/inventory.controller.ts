import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';
import { InventoryService } from './inventory.service';

const DECIMAL = /^\d{1,10}(\.\d{1,4})?$/;

class AvailabilityLineDto {
  @IsUUID()
  editionId!: string;

  @Matches(DECIMAL)
  widthCm!: string;

  @Matches(DECIMAL)
  heightCm!: string;

  @Matches(/^[A-Z0-9_]{1,40}$/)
  position!: string;
}

class CheckAvailabilityDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AvailabilityLineDto)
  lines!: AvailabilityLineDto[];

  @IsDateString()
  publicationDate!: string;
}

class SizesQuery {}

@Controller()
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  /**
   * Read-only availability, so an advertiser sees whether space exists before
   * committing rather than after paying.
   */
  @Post('inventory/availability')
  async check(@Body() dto: CheckAvailabilityDto) {
    const date = new Date(dto.publicationDate);
    const results = await this.inventory.check(dto.lines, date);
    return { publicationDate: dto.publicationDate, lines: results };
  }

  /** Standard size presets (FR-PRT-03). */
  @Get('ad-sizes')
  async sizes(@Query() _query: SizesQuery) {
    return this.inventory.listSizes();
  }
}
