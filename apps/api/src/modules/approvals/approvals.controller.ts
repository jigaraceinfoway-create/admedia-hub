import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { Principal } from '../../common/principal';
import { ApprovalsService } from './approvals.service';
import { DecideApprovalDto, RequestApprovalDto } from './dto/approval.dto';

@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Post()
  async request(@CurrentUser() principal: Principal, @Body() dto: RequestApprovalDto) {
    return this.approvals.request(principal, dto.type, dto.bookingId, dto.value, dto.remarks);
  }

  /** The caller's approval queue, filtered to what their role may decide. */
  @Get('pending')
  async pending(@CurrentUser() principal: Principal) {
    return this.approvals.pendingFor(principal);
  }

  @Post(':id/decisions')
  async decide(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideApprovalDto,
  ) {
    return this.approvals.decide(principal, id, dto.decision, dto.remarks);
  }
}
