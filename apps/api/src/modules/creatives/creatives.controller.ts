import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Principal } from '../../common/principal';
import { CreativesService } from './creatives.service';
import {
  CreateCreativeRequestDto,
  DecideCreativeDto,
  UploadCreativeVersionDto,
} from './dto/creative.dto';

@Controller()
export class CreativesController {
  constructor(private readonly creatives: CreativesService) {}

  @Post('bookings/:id/creative-requests')
  async createRequest(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body() dto: CreateCreativeRequestDto,
  ) {
    return this.creatives.createRequest(principal, bookingId, dto.source, dto.brief);
  }

  @Get('bookings/:id/creative-versions')
  async listVersions(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) bookingId: string,
  ) {
    return this.creatives.listVersions(principal, bookingId);
  }

  /** Designers and advertisers may both upload (FR-CRE-01, permission matrix §4.25.2). */
  @Roles('DESIGNER', 'PORTAL_ADMIN', 'ADVERTISER_ADMIN', 'ADVERTISER_USER')
  @Post('bookings/:id/creative-versions')
  async addVersion(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body() dto: UploadCreativeVersionDto,
  ) {
    return this.creatives.addVersion(principal, bookingId, dto);
  }

  /** Only the advertiser and Admin may approve (§4.25.2 — Designer may not). */
  @Roles('ADVERTISER_ADMIN', 'ADVERTISER_USER', 'PORTAL_ADMIN')
  @Post('creative-versions/:id/decisions')
  async decide(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) versionId: string,
    @Body() dto: DecideCreativeDto,
  ) {
    return this.creatives.decide(principal, versionId, dto.decision, dto.comments);
  }
}
