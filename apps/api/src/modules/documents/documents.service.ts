import { Injectable } from '@nestjs/common';
import { DocumentKind } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { BookingsService } from '../campaigns/bookings.service';
import type { Principal } from '../../common/principal';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly bookings: BookingsService,
  ) {}

  /** Attach a document to a booking (SRS §11, Document Management). */
  async upload(
    principal: Principal,
    bookingId: string,
    input: { kind: DocumentKind; fileName: string; mimeType: string; contentBase64: string },
  ) {
    await this.bookings.findOne(principal, bookingId); // scope check (I-1)

    const buffer = Buffer.from(input.contentBase64, 'base64');
    const stored = await this.storage.upload(`bookings/${bookingId}`, {
      buffer,
      originalName: input.fileName,
      declaredMime: input.mimeType,
    });

    return this.prisma.document.create({
      data: {
        kind: input.kind,
        bookingId,
        fileUrl: stored.key,
        fileName: stored.fileName,
        mimeType: stored.mimeType,
        fileSizeBytes: stored.sizeBytes,
        uploadedById: principal.userId,
      },
      select: {
        id: true,
        kind: true,
        fileName: true,
        mimeType: true,
        fileSizeBytes: true,
        uploadedAt: true,
      },
    });
  }

  /** List a booking's documents with freshly signed, short-lived URLs. */
  async list(principal: Principal, bookingId: string) {
    await this.bookings.findOne(principal, bookingId);
    const rows = await this.prisma.document.findMany({
      where: { bookingId },
      orderBy: { uploadedAt: 'desc' },
      select: {
        id: true,
        kind: true,
        fileName: true,
        mimeType: true,
        fileSizeBytes: true,
        fileUrl: true,
        uploadedAt: true,
        uploadedBy: { select: { fullName: true } },
      },
    });

    return Promise.all(
      rows.map(async ({ fileUrl, ...rest }) => ({
        ...rest,
        // The object key itself never leaves the server — only a signed URL
        // that expires (§5.4).
        downloadUrl: await this.storage.signedUrl(fileUrl),
      })),
    );
  }
}
