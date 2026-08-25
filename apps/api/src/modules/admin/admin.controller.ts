import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Principal } from '../../common/principal';
import { RateAdminService } from './rate-admin.service';
import { MasterDataService } from './master-data.service';
import { RateImportService } from './rate-import.service';
import { ReviseRateCardDto, UpsertTaxRuleDto } from './dto/rate-card.dto';
import {
  CommitRateImportDto,
  PreviewRateImportDto,
  ReplaceApprovalThresholdsDto,
  ReplaceCancellationBandsDto,
  UpdateAdTypeDto,
  UpsertAdSizeDto,
  UpsertCommissionRuleDto,
  UpsertHolidayDto,
  UpsertPageProfileDto,
  UpsertPortalPolicyDto,
  UpsertSlaTargetDto,
} from './dto/master-data.dto';

/**
 * Master-data administration (FR-PRC-04, FR-MST-01).
 *
 * Admin and Owner only. The permission matrix (§4.25.2) puts "Modify Rate"
 * with those two, and every response here carries the procurement rate, which
 * nobody else may see (I-2).
 */
@Roles('PORTAL_ADMIN', 'PORTAL_OWNER')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly rates: RateAdminService,
    private readonly master: MasterDataService,
    private readonly imports: RateImportService,
  ) {}

  @Get('rate-cards')
  async editions() {
    return this.rates.listEditions();
  }

  @Get('rate-cards/:editionId/versions')
  async versions(@Param('editionId', ParseUUIDPipe) editionId: string) {
    return this.rates.listVersions(editionId);
  }

  @Post('rate-cards')
  async revise(@CurrentUser() principal: Principal, @Body() dto: ReviseRateCardDto) {
    return this.rates.revise(principal, dto);
  }

  // ─── Excel import (FR-PRC-04) ─────────────────────────────────────────────
  //
  // Two phases on purpose: rate-card versions are append-only, so a bad bulk
  // import cannot be rolled back, only followed by corrections.

  /** A workbook pre-filled with every edition and its current rates. */
  @Get('rate-cards/import/template')
  async importTemplate(@Res({ passthrough: true }) res: Response) {
    const file = await this.imports.template();
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="admedia-rate-cards.xlsx"',
      'Content-Length': String(file.length),
    });
    return new StreamableFile(file);
  }

  /** Parse and validate. Writes nothing. */
  @Post('rate-cards/import/preview')
  async importPreview(@Body() dto: PreviewRateImportDto) {
    return this.imports.preview(dto.contentBase64);
  }

  /** Apply every row, or none. */
  @Post('rate-cards/import/commit')
  async importCommit(@CurrentUser() principal: Principal, @Body() dto: CommitRateImportDto) {
    return this.imports.commit(principal, dto.contentBase64, dto.checksum);
  }

  @Get('tax-rules')
  async taxRules() {
    return this.rates.listTaxRules();
  }

  @Post('tax-rules')
  async upsertTax(@CurrentUser() principal: Principal, @Body() dto: UpsertTaxRuleDto) {
    return this.rates.upsertTaxRule(principal, dto);
  }

  // ─── Approval, cancellation and commission bands ──────────────────────────
  //
  // Banded sets are replaced whole (PUT), not edited row by row. Every consumer
  // takes the first matching band, so a partial edit that leaves a gap does not
  // fail — it silently resolves to the wrong tier.

  @Get('approval-thresholds')
  async approvalThresholds() {
    return this.master.listApprovalThresholds();
  }

  @Put('approval-thresholds')
  async replaceApprovalThresholds(
    @CurrentUser() principal: Principal,
    @Body() dto: ReplaceApprovalThresholdsDto,
  ) {
    return this.master.replaceApprovalThresholds(principal, dto);
  }

  @Get('cancellation-bands')
  async cancellationBands() {
    return this.master.listCancellationBands();
  }

  @Put('cancellation-bands')
  async replaceCancellationBands(
    @CurrentUser() principal: Principal,
    @Body() dto: ReplaceCancellationBandsDto,
  ) {
    return this.master.replaceCancellationBands(principal, dto);
  }

  @Get('commission-rules')
  async commissionRules() {
    return this.master.listCommissionRules();
  }

  @Post('commission-rules')
  async upsertCommissionRule(
    @CurrentUser() principal: Principal,
    @Body() dto: UpsertCommissionRuleDto,
  ) {
    return this.master.upsertCommissionRule(principal, dto);
  }

  // ─── Operational configuration ────────────────────────────────────────────

  @Get('sla-targets')
  async slaTargets() {
    return this.master.listSlaTargets();
  }

  @Post('sla-targets')
  async upsertSlaTarget(@CurrentUser() principal: Principal, @Body() dto: UpsertSlaTargetDto) {
    return this.master.upsertSlaTarget(principal, dto);
  }

  @Get('portal-policies')
  async portalPolicies() {
    return this.master.listPortalPolicies();
  }

  @Post('portal-policies')
  async upsertPortalPolicy(
    @CurrentUser() principal: Principal,
    @Body() dto: UpsertPortalPolicyDto,
  ) {
    return this.master.upsertPortalPolicy(principal, dto);
  }

  // ─── Print catalogue and geometry ─────────────────────────────────────────

  @Get('ad-sizes')
  async adSizes() {
    return this.master.listAdSizes();
  }

  @Post('ad-sizes')
  async upsertAdSize(@CurrentUser() principal: Principal, @Body() dto: UpsertAdSizeDto) {
    return this.master.upsertAdSize(principal, dto);
  }

  @Get('page-profiles')
  async pageProfiles() {
    return this.master.listPageProfiles();
  }

  @Put('page-profiles/:editionId')
  async upsertPageProfile(
    @CurrentUser() principal: Principal,
    @Param('editionId', ParseUUIDPipe) editionId: string,
    @Body() dto: UpsertPageProfileDto,
  ) {
    return this.master.upsertPageProfile(principal, editionId, dto);
  }

  @Get('ad-types')
  async adTypes() {
    return this.master.listAdTypes();
  }

  @Put('ad-types/:id')
  async updateAdType(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdTypeDto,
  ) {
    return this.master.updateAdType(principal, id, dto);
  }

  @Get('holidays')
  async holidays() {
    return this.master.listHolidays();
  }

  @Post('holidays')
  async upsertHoliday(@CurrentUser() principal: Principal, @Body() dto: UpsertHolidayDto) {
    return this.master.upsertHoliday(principal, dto);
  }

  @Delete('holidays/:id')
  async deleteHoliday(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.master.deleteHoliday(principal, id);
  }

  @Get('changes')
  async changes() {
    return this.rates.recentChanges();
  }
}
