import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { PriceBreakdown } from '@app/types';
import { CalculatePriceDto } from './dto/calculate-price.dto';
import { PricingService } from './pricing.service';
import { AppConfig } from '../../config/app-config';

@Controller('pricing')
export class PricingController {
  constructor(
    private readonly pricing: PricingService,
    private readonly config: AppConfig,
  ) {}

  /**
   * Stateless price calculation for live UI recalculation (FR-PRC-02).
   *
   * The response is the advertiser-facing breakdown. It carries no procurement
   * rate, partner cost or portal margin — those never leave the Admin/Owner
   * surface (I-2), and the engine is never given them in the first place.
   */
  @Post('calculate')
  @HttpCode(HttpStatus.OK)
  async calculate(@Body() dto: CalculatePriceDto): Promise<PriceBreakdown> {
    return this.pricing.calculate(dto, this.config.env.DEFAULT_CURRENCY);
  }
}
