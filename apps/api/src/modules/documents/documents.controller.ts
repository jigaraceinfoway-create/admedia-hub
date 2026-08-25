import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { Principal } from '../../common/principal';
import { DocumentsService } from './documents.service';
import { UploadDocumentDto } from './dto/upload.dto';

@Controller('bookings/:id/documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Post()
  async upload(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body() dto: UploadDocumentDto,
  ) {
    return this.documents.upload(principal, bookingId, dto);
  }

  @Get()
  async list(@CurrentUser() principal: Principal, @Param('id', ParseUUIDPipe) bookingId: string) {
    return this.documents.list(principal, bookingId);
  }
}
