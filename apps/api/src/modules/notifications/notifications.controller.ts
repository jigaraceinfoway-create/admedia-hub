import { Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { Principal } from '../../common/principal';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  async list(@CurrentUser() principal: Principal) {
    return this.notifications.list(principal);
  }

  @Get('unread-count')
  async unread(@CurrentUser() principal: Principal) {
    return this.notifications.unreadCount(principal);
  }

  @Post(':id/read')
  async markRead(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.markRead(principal, id);
  }
}
