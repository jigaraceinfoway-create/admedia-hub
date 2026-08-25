import { Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Principal } from '../../common/principal';
import { TasksService } from './tasks.service';

@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  /** SLA-coloured queue, breaches first (US-ADM-03). */
  @Get()
  async list(@CurrentUser() principal: Principal) {
    return this.tasks.list(principal);
  }

  @Roles('PORTAL_ADMIN', 'PORTAL_OWNER', 'SALES_EXECUTIVE', 'DESIGNER', 'FINANCE')
  @Post(':id/complete')
  async complete(@CurrentUser() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.complete(principal, id);
  }
}
