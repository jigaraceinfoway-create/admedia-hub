import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { BookingStatus } from '@prisma/client';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { Principal } from '../../common/principal';
import { BookingsService } from './bookings.service';
import { StatusEngineService } from './status-engine.service';
import { CreateBookingDto, TransitionBookingDto } from './dto/create-booking.dto';
import { InvalidStatusTransitionError } from './status-engine.errors';

class ListQuery {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  cursor?: string;
}

@Controller()
export class BookingsController {
  constructor(
    private readonly bookings: BookingsService,
    private readonly statusEngine: StatusEngineService,
  ) {}

  @Get('campaigns')
  async campaigns(@CurrentUser() principal: Principal) {
    return this.bookings.listCampaigns(principal);
  }

  /** Scoped to the caller: partners see only their own bookings (I-1, US-MPT-03). */
  @Get('bookings')
  async list(@CurrentUser() principal: Principal, @Query() query: ListQuery) {
    return this.bookings.list(principal, query.cursor);
  }

  @Get('bookings/:id')
  async findOne(@CurrentUser() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.bookings.findOne(principal, id);
  }

  @Get('bookings/:id/history')
  async history(@CurrentUser() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.bookings.history(principal, id);
  }

  @Roles('ADVERTISER_ADMIN', 'ADVERTISER_USER', 'SALES_EXECUTIVE', 'PORTAL_ADMIN')
  @Post('bookings')
  async create(@CurrentUser() principal: Principal, @Body() dto: CreateBookingDto) {
    return this.bookings.create(principal, dto);
  }

  /**
   * Move a booking through the lifecycle.
   *
   * Every status change in the system funnels through here into the status
   * engine — no module writes booking.status directly (I-5).
   */
  @Post('bookings/:id/transitions')
  async transition(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionBookingDto,
  ) {
    // Scope first: an unauthorised caller must not be able to probe which
    // transitions are valid for someone else's booking.
    await this.bookings.findOne(principal, id);

    if (!(dto.to in BookingStatus)) {
      throw new InvalidStatusTransitionError(
        BookingStatus.DRAFT,
        dto.to as unknown as BookingStatus,
      );
    }

    return this.statusEngine.transition({
      bookingId: id,
      to: dto.to as BookingStatus,
      actorId: principal.userId,
      remarks: dto.remarks,
    });
  }
}
