import { IsEnum, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { ApprovalDecision, CreativeSource } from '@prisma/client';
import { MAX_BASE64_CHARS } from '../../../config/upload-limits';

/** Formats accepted by FR-CRE-01. Verified by magic bytes at upload, not by extension. */
export const ACCEPTED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/vnd.adobe.photoshop',
  'application/postscript',
  'video/mp4',
  'video/quicktime',
  'audio/mpeg',
  'audio/wav',
] as const;

export class CreateCreativeRequestDto {
  @IsEnum(CreativeSource)
  source!: CreativeSource;

  /** Design brief — required when source is DESIGN_REQUEST (FR-CRE-01). */
  @IsOptional()
  @IsObject()
  brief?: Record<string, unknown>;
}

export class UploadCreativeVersionDto {
  @IsString()
  @MaxLength(255)
  fileName!: string;

  @IsString()
  @MaxLength(120)
  mimeType!: string;

  /**
   * Base64 artwork.
   *
   * The advertiser sends the FILE, not a URL. Accepting a caller-supplied URL
   * would mean the artwork an RO references — the thing a publication actually
   * prints — never passes our content checks and could change or vanish after
   * approval, breaking the "immutable locked version" guarantee (I-3, I-9).
   *
   * Content type is verified by magic bytes at the storage layer; the declared
   * mimeType is only a cross-check (§5.4).
   */
  @IsString()
  @Matches(/^[A-Za-z0-9+/]+={0,2}$/, { message: 'content must be base64' })
  // Derived from MAX_UPLOAD_MB — see config/upload-limits.ts. The storage layer
  // re-checks the DECODED length, which is the authoritative limit.
  @MaxLength(MAX_BASE64_CHARS)
  contentBase64!: string;
}

export class DecideCreativeDto {
  @IsEnum(ApprovalDecision)
  decision!: ApprovalDecision;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comments?: string;
}
