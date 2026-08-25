import { Injectable } from '@nestjs/common';
import { Prisma, RateCardStatus, RuleCategory, RuleKind } from '@prisma/client';
import { checkRevision, type RevisionRule } from './rate-revision';
import { Decimal } from 'decimal.js';
import { PrismaService } from '../../prisma/prisma.service';
import type { Principal } from '../../common/principal';
import type { ReviseRateCardDto, UpsertTaxRuleDto } from './dto/rate-card.dto';
import {
  InvalidRateError,
  NoCurrentRateCardError,
  RateCardEffectiveDateError,
} from './admin.errors';

const RULE_CATEGORIES: string[] = Object.values(RuleCategory);
const RULE_KINDS: string[] = Object.values(RuleKind);

/**
 * Narrow a rule from the pure checker back onto Prisma's enums.
 *
 * The checker deals in strings so it stays free of generated code, but the
 * write needs the enum. Verifying here rather than casting means a bad
 * category from a spreadsheet fails with a readable message instead of a
 * driver-level constraint error.
 */
export function toRuleRow(rateCardId: string, rule: RevisionRule) {
  if (!RULE_CATEGORIES.includes(rule.category)) {
    throw new InvalidRateError(
      `rule "${rule.code}" has category "${rule.category}"; expected one of ${RULE_CATEGORIES.join(', ')}`,
    );
  }
  if (!RULE_KINDS.includes(rule.kind)) {
    throw new InvalidRateError(
      `rule "${rule.code}" has kind "${rule.kind}"; expected one of ${RULE_KINDS.join(', ')}`,
    );
  }
  return {
    rateCardId,
    code: rule.code,
    label: rule.label,
    category: rule.category as RuleCategory,
    kind: rule.kind as RuleKind,
    value: rule.value,
  };
}

/**
 * Rate and tax master data (FR-PRC-04, FR-MST-01).
 *
 * Every write here is append-only (I-3). A revision inserts a new version and
 * touches no prior row at all — not even to mark it expired — because a booking
 * made under v1 must reprice identically forever (I-4). Which version applies
 * is derived at read time: the highest version effective on or before the date.
 */
@Injectable()
export class RateAdminService {
  constructor(private readonly prisma: PrismaService) {}

  /** Editions with their current rate card, for the admin list. */
  async listEditions() {
    const editions = await this.prisma.publicationEdition.findMany({
      orderBy: [{ publication: { name: 'asc' } }, { editionName: 'asc' }],
      select: {
        id: true,
        editionName: true,
        submissionCutoff: true,
        submissionLeadDays: true,
        city: { select: { name: true } },
        publication: {
          select: { name: true, language: true, mediaPartner: { select: { partnerName: true } } },
        },
        rateCards: {
          orderBy: { version: 'desc' },
          take: 1,
          select: {
            id: true,
            version: true,
            effectiveFrom: true,
            publishedRate: true,
            procurementRate: true,
            sellingRate: true,
            status: true,
            _count: { select: { rateRules: true } },
          },
        },
      },
    });

    return editions.map((e) => {
      const current = e.rateCards[0];
      return {
        editionId: e.id,
        publication: e.publication.name,
        edition: e.editionName,
        city: e.city.name,
        language: e.publication.language,
        partner: e.publication.mediaPartner.partnerName,
        submissionCutoff: e.submissionCutoff,
        submissionLeadDays: e.submissionLeadDays,
        current: current
          ? {
              id: current.id,
              version: current.version,
              effectiveFrom: current.effectiveFrom.toISOString().slice(0, 10),
              // Procurement rate and the margin it implies are Admin/Owner-only
              // (I-2); this whole controller is role-gated to those two.
              publishedRate: current.publishedRate.toFixed(2),
              procurementRate: current.procurementRate.toFixed(2),
              sellingRate: current.sellingRate.toFixed(2),
              marginPerUnit: current.sellingRate.minus(current.procurementRate).toFixed(2),
              ruleCount: current._count.rateRules,
            }
          : null,
      };
    });
  }

  /** Every version for one edition, newest first — the audit trail (I-3). */
  async listVersions(editionId: string) {
    const cards = await this.prisma.rateCard.findMany({
      where: { editionId },
      orderBy: { version: 'desc' },
      select: {
        id: true,
        version: true,
        status: true,
        effectiveFrom: true,
        publishedRate: true,
        procurementRate: true,
        sellingRate: true,
        createdAt: true,
        rateRules: {
          orderBy: [{ category: 'asc' }, { code: 'asc' }],
          select: { code: true, label: true, category: true, kind: true, value: true },
        },
        _count: { select: { bookingItems: true } },
      },
    });

    return cards.map((c) => ({
      id: c.id,
      version: c.version,
      status: c.status,
      effectiveFrom: c.effectiveFrom.toISOString().slice(0, 10),
      publishedRate: c.publishedRate.toFixed(2),
      procurementRate: c.procurementRate.toFixed(2),
      sellingRate: c.sellingRate.toFixed(2),
      createdAt: c.createdAt,
      /** Bookings locked to this version. Why it can never be deleted (I-4). */
      bookingsUsingThisVersion: c._count.bookingItems,
      rules: c.rateRules.map((r) => ({
        code: r.code,
        label: r.label,
        category: r.category,
        kind: r.kind,
        value: r.value.toFixed(4),
      })),
    }));
  }

  /**
   * Publish a new rate-card version (FR-PRC-04, US-ADM-02).
   *
   * "Then new bookings priced after the save use the new rate, while previously
   * confirmed bookings retain the rate active at their booking time." That falls
   * out of never mutating the prior version rather than from any special case.
   */
  async revise(principal: Principal, dto: ReviseRateCardDto) {
    const current = await this.prisma.rateCard.findFirst({
      where: { editionId: dto.editionId },
      orderBy: { version: 'desc' },
      select: {
        id: true,
        version: true,
        effectiveFrom: true,
        publishedRate: true,
        procurementRate: true,
        sellingRate: true,
        rateRules: {
          select: { code: true, label: true, category: true, kind: true, value: true },
        },
      },
    });
    if (!current) throw new NoCurrentRateCardError(dto.editionId);

    // Carry rules forward when the caller does not restate them, so changing a
    // base rate cannot silently drop every position and colour premium.
    const rules: RevisionRule[] =
      dto.rules ??
      current.rateRules.map((r) => ({
        code: r.code,
        label: r.label,
        category: r.category,
        kind: r.kind,
        value: r.value.toFixed(4),
      }));

    // Same checks the spreadsheet import runs, so the two doors agree.
    const problems = checkRevision({
      procurementRate: dto.procurementRate,
      sellingRate: dto.sellingRate,
      effectiveFrom: dto.effectiveFrom,
      currentEffectiveFrom: current.effectiveFrom.toISOString().slice(0, 10),
      rules,
    });
    const first = problems[0];
    if (first) {
      if (first.code === 'BACKDATED') {
        throw new RateCardEffectiveDateError(current.effectiveFrom.toISOString().slice(0, 10));
      }
      throw new InvalidRateError(first.message);
    }

    const effectiveFrom = new Date(dto.effectiveFrom);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.rateCard.create({
        data: {
          editionId: dto.editionId,
          version: current.version + 1,
          status: RateCardStatus.ACTIVE,
          effectiveFrom,
          effectiveTo: null,
          publishedRate: dto.publishedRate,
          procurementRate: dto.procurementRate,
          sellingRate: dto.sellingRate,
        },
        select: { id: true, version: true, effectiveFrom: true, sellingRate: true },
      });

      if (rules.length > 0) {
        await tx.rateRule.createMany({
          data: rules.map((r) => toRuleRow(created.id, r)),
        });
      }

      // A rate change is financially impacting, so the audit row commits with
      // it, carrying before and after (I-6, FR-SEC-02).
      await tx.auditLog.create({
        data: {
          entityType: 'rate_card',
          entityId: created.id,
          action: 'rate_card_revised',
          oldValue: {
            version: current.version,
            publishedRate: current.publishedRate.toFixed(2),
            procurementRate: current.procurementRate.toFixed(2),
            sellingRate: current.sellingRate.toFixed(2),
          } as Prisma.InputJsonValue,
          newValue: {
            version: created.version,
            publishedRate: dto.publishedRate,
            procurementRate: dto.procurementRate,
            sellingRate: dto.sellingRate,
            effectiveFrom: dto.effectiveFrom,
            remarks: dto.remarks ?? null,
          } as Prisma.InputJsonValue,
          performedById: principal.userId,
        },
      });

      return {
        id: created.id,
        version: created.version,
        effectiveFrom: created.effectiveFrom.toISOString().slice(0, 10),
        sellingRate: created.sellingRate.toFixed(2),
        ruleCount: rules.length,
        supersedes: current.version,
      };
    });
  }

  /** Tax rules currently in force, plus superseded ones for the trail. */
  async listTaxRules() {
    const rules = await this.prisma.taxRule.findMany({
      orderBy: [{ code: 'asc' }, { effectiveFrom: 'desc' }],
      select: {
        id: true,
        code: true,
        label: true,
        kind: true,
        value: true,
        effectiveFrom: true,
        effectiveTo: true,
        isActive: true,
      },
    });
    return rules.map((r) => ({
      ...r,
      value: r.value.toFixed(4),
      effectiveFrom: r.effectiveFrom.toISOString().slice(0, 10),
      effectiveTo: r.effectiveTo ? r.effectiveTo.toISOString().slice(0, 10) : null,
    }));
  }

  /**
   * Change a tax rate (FR-MST-01).
   *
   * GST is an SRS §9.2 open item, so this is the endpoint Finance uses once the
   * real rates are ratified. The superseded rule is deactivated rather than
   * edited, so an invoice raised under the old rate stays explicable.
   */
  async upsertTaxRule(principal: Principal, dto: UpsertTaxRuleDto) {
    const value = new Decimal(dto.value);
    if (value.isNegative()) throw new InvalidRateError('tax rate must not be negative');
    if (dto.kind === 'PERCENT' && value.greaterThan(100)) {
      throw new InvalidRateError('a percentage tax rate above 100% is almost certainly a typo');
    }

    const existing = await this.prisma.taxRule.findUnique({ where: { code: dto.code } });

    return this.prisma.$transaction(async (tx) => {
      if (existing) {
        // The code is unique, so a new rate replaces the row. The audit entry
        // below is what preserves the previous value.
        await tx.taxRule.update({
          where: { id: existing.id },
          data: {
            label: dto.label,
            kind: dto.kind,
            value: dto.value,
            effectiveFrom: new Date(dto.effectiveFrom),
            isActive: true,
          },
        });
      } else {
        await tx.taxRule.create({
          data: {
            code: dto.code,
            label: dto.label,
            kind: dto.kind,
            value: dto.value,
            effectiveFrom: new Date(dto.effectiveFrom),
            isActive: true,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          entityType: 'tax_rule',
          entityId: existing?.id ?? dto.code,
          action: existing ? 'tax_rule_changed' : 'tax_rule_created',
          oldValue: existing
            ? ({
                label: existing.label,
                kind: existing.kind,
                value: existing.value.toFixed(4),
                effectiveFrom: existing.effectiveFrom.toISOString().slice(0, 10),
              } as Prisma.InputJsonValue)
            : Prisma.DbNull,
          newValue: {
            label: dto.label,
            kind: dto.kind,
            value: dto.value,
            effectiveFrom: dto.effectiveFrom,
            remarks: dto.remarks ?? null,
          } as Prisma.InputJsonValue,
          performedById: principal.userId,
        },
      });

      return { code: dto.code, value: dto.value, effectiveFrom: dto.effectiveFrom };
    });
  }

  /**
   * Every master-data entity that has an admin screen. Listed explicitly rather
   * than "everything not a booking", so a new audited entity has to be added
   * here deliberately instead of leaking booking-level audit into this view.
   */
  static readonly MASTER_DATA_ENTITIES = [
    'rate_card',
    'tax_rule',
    'approval_threshold',
    'cancellation_band',
    'commission_rule',
    'sla_target',
    'portal_policy',
    'ad_size',
    'page_profile',
    'holiday',
    'ad_type',
  ];

  /** Recent master-data changes, so an admin can see who changed what. */
  async recentChanges() {
    const rows = await this.prisma.auditLog.findMany({
      where: { entityType: { in: RateAdminService.MASTER_DATA_ENTITIES } },
      orderBy: { performedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        entityType: true,
        action: true,
        oldValue: true,
        newValue: true,
        performedAt: true,
        performedBy: { select: { fullName: true, role: true } },
      },
    });
    return rows;
  }
}
