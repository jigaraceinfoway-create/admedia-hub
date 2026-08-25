import { Injectable } from '@nestjs/common';
import { CommissionModel, Prisma } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { PrismaService } from '../../prisma/prisma.service';
import type { Principal } from '../../common/principal';
import {
  capacityForPosition,
  type PageGeometry,
} from '../inventory/column-centimetres';
import { validateBands, validatePercentages, type Band, type BandProblem } from './bands';
import {
  InvalidBandSetError,
  InvalidRateError,
  MasterDataInUseError,
  MasterDataNotFoundError,
} from './admin.errors';
import type {
  ReplaceApprovalThresholdsDto,
  ReplaceCancellationBandsDto,
  UpdateAdTypeDto,
  UpsertAdSizeDto,
  UpsertCommissionRuleDto,
  UpsertHolidayDto,
  UpsertPageProfileDto,
  UpsertPortalPolicyDto,
  UpsertSlaTargetDto,
} from './dto/master-data.dto';

/**
 * Master data that is not a rate card (I-10).
 *
 * Everything here is business-configurable by definition — approval tiers, SLA
 * targets, cancellation charges, commission models, page geometry, ad sizes,
 * blocked dates. Each of these was seeded with a labelled default because the
 * SRS either lists it as an open item (§9.2) or never specifies it at all, and
 * a default nobody can change is indistinguishable from a hard-coded constant.
 *
 * Two rules apply throughout:
 *
 * 1. Every write commits with its audit row in the SAME transaction (I-6).
 *    These values decide who signs off and what gets charged; a change with no
 *    record of who made it is not acceptable on any of them.
 * 2. Banded sets are replaced whole, never row by row. A partial edit can leave
 *    a gap, and every consumer of these bands takes the first match — so a gap
 *    does not raise an error, it silently picks the wrong tier.
 *
 * Unlike rate cards, these are read live rather than version-locked: a booking
 * locks its rate (I-4) but resolves its SLA and cancellation charge when the
 * event happens. Approval requests are the exception — they store the resolved
 * role at creation, so changing a tier cannot move an in-flight request.
 */
@Injectable()
export class MasterDataService {
  constructor(private readonly prisma: PrismaService) {}

  /** Audit row for a master-data change. Always inside the caller's transaction. */
  private auditWithin(
    tx: Prisma.TransactionClient,
    principal: Principal,
    entityType: string,
    entityId: string,
    action: string,
    oldValue: Prisma.InputJsonValue | typeof Prisma.DbNull,
    newValue: Prisma.InputJsonValue,
  ) {
    return tx.auditLog.create({
      data: { entityType, entityId, action, oldValue, newValue, performedById: principal.userId },
    });
  }

  private assertBandsValid(noun: string, bands: Band[], problems: BandProblem[] = []) {
    const all = [...validateBands(bands, { noun }), ...problems];
    if (all.length > 0) throw new InvalidBandSetError(noun, all);
  }

  // ─── Approval thresholds (FR-APR-03) ──────────────────────────────────────

  async listApprovalThresholds() {
    const rows = await this.prisma.approvalThreshold.findMany({
      orderBy: [{ type: 'asc' }, { minValue: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      type: r.type,
      minValue: r.minValue.toFixed(4),
      maxValue: r.maxValue === null ? null : r.maxValue.toFixed(4),
      approverRole: r.approverRole,
      label: r.label,
      isActive: r.isActive,
    }));
  }

  /**
   * Replace every tier for one approval type (US-ADM-01).
   *
   * The set must tile from zero upward with an unbounded top tier, or some
   * discount percentage would match no tier and route to nobody.
   */
  async replaceApprovalThresholds(principal: Principal, dto: ReplaceApprovalThresholdsDto) {
    this.assertBandsValid(
      'tier',
      dto.tiers.map((t) => ({ min: t.minValue, max: t.maxValue ?? null })),
    );

    const previous = await this.prisma.approvalThreshold.findMany({
      where: { type: dto.type },
      orderBy: { minValue: 'asc' },
      select: { minValue: true, maxValue: true, approverRole: true, label: true },
    });

    return this.prisma.$transaction(async (tx) => {
      // Safe to delete: ApprovalRequest stores the role it resolved to at
      // creation, so no in-flight or historical request depends on these rows.
      await tx.approvalThreshold.deleteMany({ where: { type: dto.type } });
      await tx.approvalThreshold.createMany({
        data: dto.tiers.map((t) => ({
          type: dto.type,
          minValue: t.minValue,
          maxValue: t.maxValue ?? null,
          approverRole: t.approverRole,
          label: t.label,
          isActive: true,
        })),
      });

      await this.auditWithin(
        tx,
        principal,
        'approval_threshold',
        dto.type,
        'approval_thresholds_replaced',
        {
          tiers: previous.map((p) => ({
            minValue: p.minValue.toFixed(4),
            maxValue: p.maxValue === null ? null : p.maxValue.toFixed(4),
            approverRole: p.approverRole,
            label: p.label,
          })),
        } as Prisma.InputJsonValue,
        { tiers: dto.tiers, remarks: dto.remarks ?? null } as unknown as Prisma.InputJsonValue,
      );

      return { type: dto.type, tierCount: dto.tiers.length };
    });
  }

  // ─── Cancellation bands (FR-CAN-01) ───────────────────────────────────────

  async listCancellationBands() {
    const rows = await this.prisma.cancellationBand.findMany({
      orderBy: [{ mediaPartnerId: 'asc' }, { minDaysBefore: 'asc' }],
      include: { mediaPartner: { select: { partnerName: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      mediaPartnerId: r.mediaPartnerId,
      partner: r.mediaPartner?.partnerName ?? null,
      minDaysBefore: r.minDaysBefore,
      maxDaysBefore: r.maxDaysBefore,
      percentage: r.percentage.toFixed(4),
      isActive: r.isActive,
    }));
  }

  /** Replace the whole band set for one partner, or the portal default. */
  async replaceCancellationBands(principal: Principal, dto: ReplaceCancellationBandsDto) {
    const partnerId = dto.mediaPartnerId ?? null;
    this.assertBandsValid(
      'band',
      dto.bands.map((b) => ({
        min: String(b.minDaysBefore),
        max: b.maxDaysBefore === null || b.maxDaysBefore === undefined ? null : String(b.maxDaysBefore),
      })),
      validatePercentages(dto.bands),
    );

    if (partnerId) {
      const partner = await this.prisma.mediaPartner.findUnique({ where: { id: partnerId } });
      if (!partner) throw new MasterDataNotFoundError('Media partner', partnerId);
    }

    const previous = await this.prisma.cancellationBand.findMany({
      where: { mediaPartnerId: partnerId },
      orderBy: { minDaysBefore: 'asc' },
      select: { minDaysBefore: true, maxDaysBefore: true, percentage: true },
    });

    return this.prisma.$transaction(async (tx) => {
      // Refunds store the computed amount, not a reference to the band, so
      // replacing these rows cannot restate a refund already issued.
      await tx.cancellationBand.deleteMany({ where: { mediaPartnerId: partnerId } });
      await tx.cancellationBand.createMany({
        data: dto.bands.map((b) => ({
          mediaPartnerId: partnerId,
          minDaysBefore: b.minDaysBefore,
          maxDaysBefore: b.maxDaysBefore ?? null,
          percentage: b.percentage,
          isActive: true,
        })),
      });

      await this.auditWithin(
        tx,
        principal,
        'cancellation_band',
        partnerId ?? 'PORTAL_DEFAULT',
        'cancellation_bands_replaced',
        {
          bands: previous.map((p) => ({
            minDaysBefore: p.minDaysBefore,
            maxDaysBefore: p.maxDaysBefore,
            percentage: p.percentage.toFixed(4),
          })),
        } as Prisma.InputJsonValue,
        { bands: dto.bands, remarks: dto.remarks ?? null } as unknown as Prisma.InputJsonValue,
      );

      return { mediaPartnerId: partnerId, bandCount: dto.bands.length };
    });
  }

  // ─── Commission rules (FR-COM-01) ─────────────────────────────────────────

  async listCommissionRules() {
    const rows = await this.prisma.commissionRule.findMany({
      orderBy: [{ mediaPartnerId: 'asc' }, { effectiveFrom: 'desc' }],
      include: {
        mediaPartner: { select: { partnerName: true } },
        slabs: { orderBy: { minAmount: 'asc' } },
        _count: { select: { commissions: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      mediaPartnerId: r.mediaPartnerId,
      partner: r.mediaPartner.partnerName,
      model: r.model,
      value: r.value.toFixed(4),
      effectiveFrom: r.effectiveFrom.toISOString().slice(0, 10),
      isActive: r.isActive,
      /** Commissions already computed under this rule. Why it is never deleted. */
      commissionsUsingThisRule: r._count.commissions,
      slabs: r.slabs.map((s) => ({
        minAmount: s.minAmount.toFixed(2),
        maxAmount: s.maxAmount === null ? null : s.maxAmount.toFixed(2),
        percentage: s.percentage.toFixed(4),
      })),
    }));
  }

  /**
   * Supersede a partner's commission rule.
   *
   * The previous rule is deactivated rather than deleted, because commissions
   * already computed point at it and an explicable settlement needs the rule
   * that produced it to still exist (I-3 in spirit).
   */
  async upsertCommissionRule(principal: Principal, dto: UpsertCommissionRuleDto) {
    const partner = await this.prisma.mediaPartner.findUnique({
      where: { id: dto.mediaPartnerId },
      select: { partnerName: true },
    });
    if (!partner) throw new MasterDataNotFoundError('Media partner', dto.mediaPartnerId);

    const slabs = dto.slabs ?? [];
    if (dto.model === CommissionModel.SLAB) {
      if (slabs.length === 0) {
        throw new InvalidRateError('the SLAB model requires at least one slab');
      }
      this.assertBandsValid(
        'slab',
        slabs.map((s) => ({ min: s.minAmount, max: s.maxAmount ?? null })),
        validatePercentages(slabs),
      );
    } else {
      if (slabs.length > 0) {
        throw new InvalidRateError(`slabs apply only to the SLAB model, not ${dto.model}`);
      }
      // Only PERCENTAGE reads `value` as a percentage: FIXED is an amount in
      // rupees, and MARGIN ignores it entirely (the portal keeps the whole
      // spread). Applying a 100 ceiling to those would reject valid input.
      if (dto.model === CommissionModel.PERCENTAGE && new Decimal(dto.value).greaterThan(100)) {
        throw new InvalidRateError(`a PERCENTAGE commission of ${dto.value}% is above 100%`);
      }
    }

    const current = await this.prisma.commissionRule.findFirst({
      where: { mediaPartnerId: dto.mediaPartnerId, isActive: true },
      orderBy: { effectiveFrom: 'desc' },
      include: { slabs: true },
    });

    return this.prisma.$transaction(async (tx) => {
      if (current) {
        await tx.commissionRule.update({
          where: { id: current.id },
          data: { isActive: false, effectiveTo: new Date(dto.effectiveFrom) },
        });
      }

      const created = await tx.commissionRule.create({
        data: {
          mediaPartnerId: dto.mediaPartnerId,
          model: dto.model,
          value: dto.value,
          effectiveFrom: new Date(dto.effectiveFrom),
          isActive: true,
          slabs: {
            create: slabs.map((s) => ({
              minAmount: s.minAmount,
              maxAmount: s.maxAmount ?? null,
              percentage: s.percentage,
            })),
          },
        },
        select: { id: true, model: true, value: true, effectiveFrom: true },
      });

      await this.auditWithin(
        tx,
        principal,
        'commission_rule',
        created.id,
        'commission_rule_changed',
        current
          ? ({
              model: current.model,
              value: current.value.toFixed(4),
              effectiveFrom: current.effectiveFrom.toISOString().slice(0, 10),
              slabs: current.slabs.map((s) => ({
                minAmount: s.minAmount.toFixed(2),
                maxAmount: s.maxAmount === null ? null : s.maxAmount.toFixed(2),
                percentage: s.percentage.toFixed(4),
              })),
            } as Prisma.InputJsonValue)
          : Prisma.DbNull,
        {
          partner: partner.partnerName,
          model: dto.model,
          value: dto.value,
          effectiveFrom: dto.effectiveFrom,
          slabs,
          remarks: dto.remarks ?? null,
        } as unknown as Prisma.InputJsonValue,
      );

      return {
        id: created.id,
        model: created.model,
        value: created.value.toFixed(4),
        effectiveFrom: created.effectiveFrom.toISOString().slice(0, 10),
        slabCount: slabs.length,
        supersedes: current?.id ?? null,
      };
    });
  }

  // ─── SLA targets (FR-TSK-02) ──────────────────────────────────────────────

  async listSlaTargets() {
    const rows = await this.prisma.slaTarget.findMany({ orderBy: { taskType: 'asc' } });
    return rows.map((r) => ({
      id: r.id,
      taskType: r.taskType,
      team: r.team,
      targetHours: r.targetHours,
      amberAtRatio: r.amberAtRatio.toFixed(2),
      isActive: r.isActive,
    }));
  }

  async upsertSlaTarget(principal: Principal, dto: UpsertSlaTargetDto) {
    const existing = await this.prisma.slaTarget.findUnique({ where: { taskType: dto.taskType } });

    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.slaTarget.upsert({
        where: { taskType: dto.taskType },
        create: {
          taskType: dto.taskType,
          team: dto.team,
          targetHours: dto.targetHours,
          amberAtRatio: dto.amberAtRatio,
          isActive: dto.isActive ?? true,
        },
        update: {
          team: dto.team,
          targetHours: dto.targetHours,
          amberAtRatio: dto.amberAtRatio,
          isActive: dto.isActive ?? true,
        },
        select: { id: true, taskType: true, targetHours: true },
      });

      await this.auditWithin(
        tx,
        principal,
        'sla_target',
        saved.id,
        existing ? 'sla_target_changed' : 'sla_target_created',
        existing
          ? ({
              team: existing.team,
              targetHours: existing.targetHours,
              amberAtRatio: existing.amberAtRatio.toFixed(2),
              isActive: existing.isActive,
            } as Prisma.InputJsonValue)
          : Prisma.DbNull,
        { ...dto, remarks: dto.remarks ?? null } as unknown as Prisma.InputJsonValue,
      );

      // Open tasks keep the due date they were created with; changing a target
      // retimes future work, not work already promised to someone.
      return saved;
    });
  }

  // ─── Portal policies ──────────────────────────────────────────────────────

  async listPortalPolicies() {
    const rows = await this.prisma.portalPolicy.findMany({ orderBy: { key: 'asc' } });
    return rows.map((r) => ({
      id: r.id,
      key: r.key,
      value: r.value.toFixed(4),
      label: r.label,
      isActive: r.isActive,
    }));
  }

  async upsertPortalPolicy(principal: Principal, dto: UpsertPortalPolicyDto) {
    // Every policy currently in use is a percentage; a value above 100 is a
    // decimal slip that would silently overcharge a cancellation.
    if (dto.key.endsWith('_PERCENT') && new Decimal(dto.value).greaterThan(100)) {
      throw new InvalidRateError(`${dto.key} of ${dto.value} is above 100%`);
    }

    const existing = await this.prisma.portalPolicy.findUnique({ where: { key: dto.key } });

    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.portalPolicy.upsert({
        where: { key: dto.key },
        create: {
          key: dto.key,
          value: dto.value,
          label: dto.label,
          isActive: dto.isActive ?? true,
        },
        update: { value: dto.value, label: dto.label, isActive: dto.isActive ?? true },
        select: { id: true, key: true, value: true },
      });

      await this.auditWithin(
        tx,
        principal,
        'portal_policy',
        saved.id,
        existing ? 'portal_policy_changed' : 'portal_policy_created',
        existing
          ? ({
              value: existing.value.toFixed(4),
              label: existing.label,
              isActive: existing.isActive,
            } as Prisma.InputJsonValue)
          : Prisma.DbNull,
        { ...dto, remarks: dto.remarks ?? null } as unknown as Prisma.InputJsonValue,
      );

      return { key: saved.key, value: saved.value.toFixed(4) };
    });
  }

  // ─── Ad sizes (FR-PRT-03) ─────────────────────────────────────────────────

  async listAdSizes() {
    const rows = await this.prisma.adSize.findMany({ orderBy: { code: 'asc' } });
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      label: r.label,
      widthCm: r.widthCm.toFixed(2),
      heightCm: r.heightCm.toFixed(2),
      isFullPage: r.isFullPage,
      isActive: r.isActive,
    }));
  }

  /**
   * Ad sizes are presets, not constraints: a booking stores its own dimensions,
   * so changing a preset never restates a booking already made.
   */
  async upsertAdSize(principal: Principal, dto: UpsertAdSizeDto) {
    if (new Decimal(dto.widthCm).lessThanOrEqualTo(0) || new Decimal(dto.heightCm).lessThanOrEqualTo(0)) {
      throw new InvalidRateError('ad size dimensions must be greater than zero');
    }

    const existing = await this.prisma.adSize.findUnique({ where: { code: dto.code } });

    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.adSize.upsert({
        where: { code: dto.code },
        create: {
          code: dto.code,
          label: dto.label,
          widthCm: dto.widthCm,
          heightCm: dto.heightCm,
          isFullPage: dto.isFullPage ?? false,
          isActive: dto.isActive ?? true,
        },
        update: {
          label: dto.label,
          widthCm: dto.widthCm,
          heightCm: dto.heightCm,
          isFullPage: dto.isFullPage ?? false,
          isActive: dto.isActive ?? true,
        },
        select: { id: true, code: true },
      });

      await this.auditWithin(
        tx,
        principal,
        'ad_size',
        saved.id,
        existing ? 'ad_size_changed' : 'ad_size_created',
        existing
          ? ({
              label: existing.label,
              widthCm: existing.widthCm.toFixed(2),
              heightCm: existing.heightCm.toFixed(2),
              isFullPage: existing.isFullPage,
              isActive: existing.isActive,
            } as Prisma.InputJsonValue)
          : Prisma.DbNull,
        { ...dto, remarks: dto.remarks ?? null } as unknown as Prisma.InputJsonValue,
      );

      return saved;
    });
  }

  // ─── Page geometry (FR-PRT-03) ────────────────────────────────────────────

  async listPageProfiles() {
    const editions = await this.prisma.publicationEdition.findMany({
      orderBy: [{ publication: { name: 'asc' } }, { editionName: 'asc' }],
      select: {
        id: true,
        editionName: true,
        city: { select: { name: true } },
        publication: { select: { name: true } },
        pageProfile: true,
      },
    });
    return editions.map((e) => {
      const geometry = e.pageProfile
        ? {
            columnsPerPage: e.pageProfile.columnsPerPage,
            columnWidthCm: e.pageProfile.columnWidthCm.toFixed(2),
            pageHeightCm: e.pageProfile.pageHeightCm.toFixed(2),
          }
        : null;
      return {
        editionId: e.id,
        publication: e.publication.name,
        edition: e.editionName,
        city: e.city.name,
        profile: geometry,
        /** What one page holds, so the number being edited means something. */
        pageCapacityCcm: geometry ? capacityForPosition('FRONT_PAGE', geometry).toFixed(2) : null,
      };
    });
  }

  /**
   * Change an edition's page geometry (SRS GAP — seeded as UNCONFIRMED).
   *
   * Capacity is denormalised onto every `page_inventory` row when that row is
   * created, so a geometry change leaves already-created future dates holding
   * the OLD capacity. Recompute them here, in the same transaction, or the
   * change appears to work and then silently does not apply to any date that
   * has already been booked once.
   *
   * Past dates are left alone: what a page held last week is history, and
   * rewriting it would misstate what was actually sold.
   */
  async upsertPageProfile(
    principal: Principal,
    editionId: string,
    dto: UpsertPageProfileDto,
    now: Date = new Date(),
  ) {
    const edition = await this.prisma.publicationEdition.findUnique({
      where: { id: editionId },
      select: { id: true, editionName: true },
    });
    if (!edition) throw new MasterDataNotFoundError('Publication edition', editionId);

    const geometry: PageGeometry = {
      columnsPerPage: dto.columnsPerPage,
      columnWidthCm: dto.columnWidthCm,
      pageHeightCm: dto.pageHeightCm,
    };

    const existing = await this.prisma.pageProfile.findUnique({ where: { editionId } });
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    const future = await this.prisma.pageInventory.findMany({
      where: { editionId, publicationDate: { gte: today } },
      select: { id: true, publicationDate: true, positionCode: true, bookedCcm: true },
    });

    // A page cannot be made smaller than what has already been sold on it.
    // Refusing names the date and position so the admin can see what to cancel.
    const wouldOversell = future
      .map((row) => ({
        row,
        capacity: capacityForPosition(row.positionCode, geometry),
      }))
      .filter(({ row, capacity }) => new Decimal(row.bookedCcm.toFixed(2)).greaterThan(capacity));

    const worst = wouldOversell[0];
    if (worst) {
      throw new MasterDataInUseError(
        `Page geometry for ${edition.editionName}`,
        `${wouldOversell.length} already-booked date(s) would exceed the new capacity, ` +
          `starting with ${worst.row.positionCode} on ` +
          `${worst.row.publicationDate.toISOString().slice(0, 10)} ` +
          `(${worst.row.bookedCcm.toFixed(2)} column-cm booked, new capacity ${worst.capacity.toFixed(2)})`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.pageProfile.upsert({
        where: { editionId },
        create: { editionId, ...geometry },
        update: geometry,
        select: { id: true },
      });

      for (const { row, capacity } of future.map((row) => ({
        row,
        capacity: capacityForPosition(row.positionCode, geometry),
      }))) {
        await tx.pageInventory.update({
          where: { id: row.id },
          data: { capacityCcm: capacity.toFixed(2) },
        });
      }

      await this.auditWithin(
        tx,
        principal,
        'page_profile',
        saved.id,
        existing ? 'page_profile_changed' : 'page_profile_created',
        existing
          ? ({
              columnsPerPage: existing.columnsPerPage,
              columnWidthCm: existing.columnWidthCm.toFixed(2),
              pageHeightCm: existing.pageHeightCm.toFixed(2),
            } as Prisma.InputJsonValue)
          : Prisma.DbNull,
        {
          ...geometry,
          inventoryRowsRecomputed: future.length,
          remarks: dto.remarks ?? null,
        } as unknown as Prisma.InputJsonValue,
      );

      return {
        editionId,
        ...geometry,
        pageCapacityCcm: capacityForPosition('FRONT_PAGE', geometry).toFixed(2),
        inventoryRowsRecomputed: future.length,
      };
    });
  }

  // ─── Holidays and blocked dates (FR-PRT-05) ───────────────────────────────

  async listHolidays() {
    const rows = await this.prisma.holiday.findMany({ orderBy: { date: 'asc' } });
    return rows.map((r) => ({
      id: r.id,
      date: r.date.toISOString().slice(0, 10),
      name: r.name,
      isBlocked: r.isBlocked,
    }));
  }

  /** Bookings on a date that are not cancelled — what blocking it would strand. */
  private async liveBookingsOn(date: Date): Promise<number> {
    return this.prisma.campaignBooking.count({
      where: { publicationDate: date, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
    });
  }

  async upsertHoliday(principal: Principal, dto: UpsertHolidayDto) {
    const date = new Date(dto.date);
    const blocking = dto.isBlocked ?? false;

    if (blocking) {
      // Blocking a date the portal has already sold would leave those bookings
      // pointing at a date the system says cannot be booked.
      const live = await this.liveBookingsOn(date);
      if (live > 0) {
        throw new MasterDataInUseError(
          `${dto.date}`,
          `${live} live booking(s) already exist on that date; cancel them before blocking it`,
        );
      }
    }

    const existing = await this.prisma.holiday.findFirst({
      where: { date, name: dto.name },
    });

    return this.prisma.$transaction(async (tx) => {
      const saved = existing
        ? await tx.holiday.update({
            where: { id: existing.id },
            data: { isBlocked: blocking },
            select: { id: true, name: true, isBlocked: true },
          })
        : await tx.holiday.create({
            data: { date, name: dto.name, isBlocked: blocking },
            select: { id: true, name: true, isBlocked: true },
          });

      await this.auditWithin(
        tx,
        principal,
        'holiday',
        saved.id,
        existing ? 'holiday_changed' : 'holiday_created',
        existing
          ? ({ name: existing.name, isBlocked: existing.isBlocked } as Prisma.InputJsonValue)
          : Prisma.DbNull,
        { date: dto.date, ...saved, remarks: dto.remarks ?? null } as unknown as Prisma.InputJsonValue,
      );

      return { ...saved, date: dto.date };
    });
  }

  async deleteHoliday(principal: Principal, id: string) {
    const existing = await this.prisma.holiday.findUnique({ where: { id } });
    if (!existing) throw new MasterDataNotFoundError('Holiday', id);

    return this.prisma.$transaction(async (tx) => {
      await tx.holiday.delete({ where: { id } });
      await this.auditWithin(
        tx,
        principal,
        'holiday',
        id,
        'holiday_deleted',
        {
          date: existing.date.toISOString().slice(0, 10),
          name: existing.name,
          isBlocked: existing.isBlocked,
        } as Prisma.InputJsonValue,
        { deleted: true } as Prisma.InputJsonValue,
      );
      return { id, deleted: true };
    });
  }

  // ─── Ad types (FR-PRT-03) ─────────────────────────────────────────────────

  async listAdTypes() {
    const rows = await this.prisma.adType.findMany({
      orderBy: { code: 'asc' },
      include: { _count: { select: { bookings: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      label: r.label,
      isActive: r.isActive,
      bookingsUsingThisType: r._count.bookings,
    }));
  }

  /**
   * Relabel or retire an ad type. The code itself is a schema enum and bookings
   * reference the row, so a type is deactivated rather than removed — otherwise
   * every historical booking of that type loses its label.
   */
  async updateAdType(principal: Principal, id: string, dto: UpdateAdTypeDto) {
    const existing = await this.prisma.adType.findUnique({ where: { id } });
    if (!existing) throw new MasterDataNotFoundError('Ad type', id);

    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.adType.update({
        where: { id },
        data: { label: dto.label, isActive: dto.isActive },
        select: { id: true, code: true, label: true, isActive: true },
      });

      await this.auditWithin(
        tx,
        principal,
        'ad_type',
        id,
        'ad_type_changed',
        { label: existing.label, isActive: existing.isActive } as Prisma.InputJsonValue,
        { label: dto.label, isActive: dto.isActive, remarks: dto.remarks ?? null } as Prisma.InputJsonValue,
      );

      return saved;
    });
  }
}
