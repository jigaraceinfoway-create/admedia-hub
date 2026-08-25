import { IsEnum, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { DocumentKind } from '@prisma/client';
import { MAX_BASE64_CHARS } from '../../../config/upload-limits';

export class UploadDocumentDto {
  @IsEnum(DocumentKind)
  kind!: DocumentKind;

  @IsString()
  @MaxLength(255)
  fileName!: string;

  @IsString()
  @MaxLength(120)
  mimeType!: string;

  /**
   * Base64 file content.
   *
   * A JSON body keeps the whole surface uniformly validated by the global
   * ValidationPipe. Multipart would need its own parser and its own validation
   * path, and a second way in is a second thing to get wrong. This cap bounds
   * the request; the storage service re-checks the decoded length, which is the
   * authoritative limit.
   */
  @IsString()
  @Matches(/^[A-Za-z0-9+/]+={0,2}$/, { message: 'content must be base64' })
  // Derived from MAX_UPLOAD_MB — see config/upload-limits.ts.
  @MaxLength(MAX_BASE64_CHARS)
  contentBase64!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  externalReference?: string;
}
