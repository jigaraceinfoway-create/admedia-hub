import { Controller, Get } from '@nestjs/common';
import { ACCEPTED_MIME_TYPES } from '../creatives/dto/creative.dto';
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB,
  type UploadLimits,
} from '../../config/upload-limits';

@Controller('config')
export class ClientConfigController {
  /**
   * Limits the client needs in order to fail fast.
   *
   * Served rather than hard-coded in the UI so the number a user is shown is
   * the number the server actually enforces — the two cannot drift.
   */
  @Get('upload')
  uploadLimits(): UploadLimits {
    return {
      maxUploadMb: MAX_UPLOAD_MB,
      maxUploadBytes: MAX_UPLOAD_BYTES,
      acceptedMimeTypes: ACCEPTED_MIME_TYPES,
    };
  }
}
