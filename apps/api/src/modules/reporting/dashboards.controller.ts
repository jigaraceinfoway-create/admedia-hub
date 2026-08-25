import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Principal } from '../../common/principal';
import { DashboardsService } from './dashboards.service';

@Controller('dashboards')
export class DashboardsController {
  constructor(private readonly dashboards: DashboardsService) {}

  @Get('advertiser')
  async advertiser(@CurrentUser() principal: Principal) {
    return this.dashboards.advertiser(principal);
  }

  @Roles('PORTAL_OWNER', 'PORTAL_ADMIN', 'FINANCE')
  @Get('owner')
  async owner(@CurrentUser() principal: Principal) {
    return this.dashboards.owner(principal);
  }

  @Get('partner')
  async partner(@CurrentUser() principal: Principal) {
    return this.dashboards.partner(principal);
  }
}
