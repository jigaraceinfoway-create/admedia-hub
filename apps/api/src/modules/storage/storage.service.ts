import { randomUUID } from 'node:crypto';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { AppConfig } from '../../config/app-config';
import { sanitizeFilename, verifyContentType } from './magic-bytes';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '../../config/upload-limits';

export class FileTooLargeError extends Error {
  constructor(maxMb: number) {
    super(`File exceeds the ${maxMb} MB limit`);
    this.name = 'FileTooLargeError';
  }
}

export interface StoredObject {
  readonly key: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
}

/**
 * Object storage for creatives, proofs and invoice PDFs (AGENTS.md §6.2).
 *
 * Uploads are never served from the API process or a web root — they go to
 * S3-compatible storage and come back only as short-lived signed URLs, so an
 * uploaded file can never be executed by the server that holds it (§5.4).
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly signedUrlTtl: number;

  constructor(private readonly config: AppConfig) {
    const env = process.env;
    this.bucket = env.S3_BUCKET ?? 'admedia-local';
    this.signedUrlTtl = Number(env.S3_SIGNED_URL_TTL ?? 900);
    this.client = new S3Client({
      endpoint: env.S3_ENDPOINT ?? 'http://storage:9000',
      region: env.S3_REGION ?? 'us-east-1',
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY ?? 'minioadmin',
        secretAccessKey: env.S3_SECRET_KEY ?? 'minioadmin',
      },
      // MinIO serves buckets as a path segment, not a subdomain.
      forcePathStyle: (env.S3_FORCE_PATH_STYLE ?? 'true') === 'true',
    });
  }

  /** Create the bucket on boot so a fresh stack can accept uploads immediately. */
  async onModuleInit(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
        this.logger.log(`Created object storage bucket "${this.bucket}"`);
      } catch (error) {
        // Storage being unavailable must not stop the API from serving
        // everything that does not touch it.
        this.logger.warn(
          `Could not ensure bucket "${this.bucket}": ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }
  }

  /**
   * Store an upload after verifying it really is what it claims to be.
   *
   * Order matters: size, then magic bytes, then write. Verifying after the
   * write would mean a rejected file had already been persisted.
   */
  async upload(
    prefix: string,
    file: { buffer: Buffer; originalName: string; declaredMime: string },
  ): Promise<StoredObject> {
    // Authoritative check: the DECODED size, after base64 is expanded.
    if (file.buffer.length > MAX_UPLOAD_BYTES) throw new FileTooLargeError(MAX_UPLOAD_MB);

    const detectedMime = verifyContentType(file.buffer, file.declaredMime);
    const safeName = sanitizeFilename(file.originalName);

    // A random key prefix means a caller cannot overwrite someone else's object
    // by choosing a colliding filename.
    const key = `${prefix}/${randomUUID()}/${safeName}`;

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: detectedMime,
        // Force a download rather than inline rendering: an inline SVG or HTML
        // would otherwise execute in the viewer's origin.
        ContentDisposition: `attachment; filename="${safeName}"`,
      }),
    );

    return {
      key,
      fileName: safeName,
      mimeType: detectedMime,
      sizeBytes: file.buffer.length,
    };
  }

  /** Short-lived signed URL. Objects are never public (§5.4). */
  async signedUrl(key: string): Promise<string> {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: this.signedUrlTtl,
    });
  }
}
