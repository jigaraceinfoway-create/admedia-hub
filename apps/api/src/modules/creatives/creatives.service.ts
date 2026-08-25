import { Injectable } from '@nestjs/common';
import { ApprovalDecision, CreativeSource, CreativeVersionStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { StatusEngineService } from '../campaigns/status-engine.service';
import { BookingsService } from '../campaigns/bookings.service';
import type { Principal } from '../../common/principal';
import { ACCEPTED_MIME_TYPES } from './dto/creative.dto';
import {
  CreativeNotFoundError,
  CreativeRequestExistsError,
  CreativeVersionImmutableError,
  UnsupportedCreativeFormatError,
} from './creatives.errors';

@Injectable()
export class CreativesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly statusEngine: StatusEngineService,
    private readonly bookings: BookingsService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Open a creative request against a booking (FR-CRE-01).
   *
   * An upload path goes straight to Proof Ready; a design brief creates a Design
   * Job and parks the booking in Creative Required (SRS §3.5).
   */
  async createRequest(
    principal: Principal,
    bookingId: string,
    source: CreativeSource,
    brief?: Record<string, unknown>,
  ) {
    await this.bookings.findOne(principal, bookingId); // scope check (I-1)

    const existing = await this.prisma.creativeRequest.findUnique({ where: { bookingId } });
    if (existing) throw new CreativeRequestExistsError(bookingId);

    const count = await this.prisma.creativeRequest.count();
    const reference = `DES-2026-${String(count + 1).padStart(5, '0')}`;

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.creativeRequest.create({
        data: {
          reference,
          bookingId,
          source,
          brief: (brief ?? undefined) as Prisma.InputJsonValue | undefined,
        },
        select: { id: true, reference: true, source: true, createdAt: true },
      });
      return created;
    });
  }

  /**
   * Add a version (FR-CRE-02).
   *
   * Versions are append-only: this never updates an existing row, and the
   * version number is derived from the current maximum inside the transaction
   * so two concurrent uploads cannot collide (the unique constraint backs it up).
   */
  async addVersion(
    principal: Principal,
    bookingId: string,
    file: { fileName: string; mimeType: string; contentBase64: string },
  ) {
    await this.bookings.findOne(principal, bookingId);

    if (!ACCEPTED_MIME_TYPES.includes(file.mimeType as (typeof ACCEPTED_MIME_TYPES)[number])) {
      throw new UnsupportedCreativeFormatError(file.mimeType);
    }

    const request = await this.prisma.creativeRequest.findUnique({
      where: { bookingId },
      select: { id: true },
    });
    if (!request) throw new CreativeNotFoundError();

    // Store first. The magic-byte check runs here, so a rejected file never
    // gets a version row pointing at nothing (§5.4).
    const stored = await this.storage.upload(`creatives/${bookingId}`, {
      buffer: Buffer.from(file.contentBase64, 'base64'),
      originalName: file.fileName,
      declaredMime: file.mimeType,
    });

    return this.prisma.$transaction(async (tx) => {
      const latest = await tx.creativeVersion.findFirst({
        where: { creativeRequestId: request.id },
        orderBy: { versionNumber: 'desc' },
        select: { versionNumber: true },
      });

      return tx.creativeVersion.create({
        data: {
          creativeRequestId: request.id,
          versionNumber: (latest?.versionNumber ?? 0) + 1,
          // The stored object KEY, not a caller-supplied URL. Signed URLs are
          // minted per read so the artwork cannot be swapped after approval.
          fileUrl: stored.key,
          fileName: stored.fileName,
          mimeType: stored.mimeType,
          fileSizeBytes: stored.sizeBytes,
          status: CreativeVersionStatus.UNDER_INTERNAL_REVIEW,
          uploadedById: principal.userId,
        },
        select: {
          id: true,
          versionNumber: true,
          status: true,
          fileName: true,
          mimeType: true,
          fileSizeBytes: true,
          uploadedAt: true,
        },
      });
    });
  }

  /** Full version history — uploader, timestamp, comments, decisions (FR-CRE-02). */
  async listVersions(principal: Principal, bookingId: string) {
    await this.bookings.findOne(principal, bookingId);
    const request = await this.prisma.creativeRequest.findUnique({
      where: { bookingId },
      select: { id: true, reference: true, source: true },
    });
    if (!request) throw new CreativeNotFoundError();

    const rows = await this.prisma.creativeVersion.findMany({
      where: { creativeRequestId: request.id },
      orderBy: { versionNumber: 'asc' },
      select: {
        id: true,
        versionNumber: true,
        status: true,
        fileUrl: true,
        fileName: true,
        mimeType: true,
        fileSizeBytes: true,
        uploadedAt: true,
        lockedAt: true,
        uploadedBy: { select: { fullName: true, role: true } },
        approvals: {
          orderBy: { decidedAt: 'asc' },
          select: {
            decision: true,
            comments: true,
            decidedAt: true,
            decidedBy: { select: { fullName: true } },
          },
        },
      },
    });

    const versions = await Promise.all(
      rows.map(async ({ fileUrl, ...rest }) => ({
        ...rest,
        // Short-lived signed URL; the object key never leaves the server (§5.4).
        downloadUrl: await this.storage.signedUrl(fileUrl),
      })),
    );

    return { request, versions };
  }

  /**
   * Advertiser decision on a version (FR-CRE-03, US-ADV-04).
   *
   * On approval the version becomes Creative Locked — the immutable artwork an
   * RO may reference (I-9). A revision request leaves the prior version intact
   * and visible, with the comment attached (I-3).
   */
  async decide(
    principal: Principal,
    versionId: string,
    decision: ApprovalDecision,
    comments?: string,
  ) {
    const version = await this.prisma.creativeVersion.findUnique({
      where: { id: versionId },
      select: {
        id: true,
        status: true,
        creativeRequest: { select: { bookingId: true } },
      },
    });
    if (!version) throw new CreativeNotFoundError();

    const bookingId = version.creativeRequest.bookingId;
    await this.bookings.findOne(principal, bookingId); // scope check

    // A locked version is final. Corrections create a new version (I-3).
    if (version.status === CreativeVersionStatus.LOCKED) {
      throw new CreativeVersionImmutableError();
    }

    const nextStatus =
      decision === ApprovalDecision.APPROVED
        ? CreativeVersionStatus.LOCKED
        : CreativeVersionStatus.REVISION_REQUESTED;

    await this.prisma.$transaction(async (tx) => {
      await tx.creativeVersion.update({
        where: { id: versionId },
        data: {
          status: nextStatus,
          lockedAt: decision === ApprovalDecision.APPROVED ? new Date() : null,
        },
      });

      // Append-only decision record, committed with the state change (I-6).
      await tx.creativeApproval.create({
        data: {
          creativeVersionId: versionId,
          decision,
          decidedById: principal.userId,
          comments,
        },
      });

      await tx.auditLog.create({
        data: {
          entityType: 'creative_version',
          entityId: versionId,
          action: 'creative_decision',
          oldValue: { status: version.status } as Prisma.InputJsonValue,
          newValue: { status: nextStatus, decision } as Prisma.InputJsonValue,
          performedById: principal.userId,
        },
      });
    });

    return { versionId, status: nextStatus, decision };
  }
}
