import { Injectable } from '@nestjs/common';
import { RuleCategory } from '@prisma/client';
import type { PriceBreakdown } from '@app/types';
import { calculatePrice, type PricingLineInput, type RateRule } from '@app/pricing';
import { PrismaService } from '../../prisma/prisma.service';
import type { CalculatePriceDto } from './dto/calculate-price.dto';
import { EditionNotBookableError } from './pricing.errors';

/**
 * Resolves master data, then delegates every arithmetic decision to the pure
 * engine in @app/pricing.
 *
 * This service holds no formula of its own. Two implementations of the same
 * pricing that could drift apart is a defect (AGENTS.md §3.6), so the live
 * `POST /pricing/calculate` path and booking persistence both land here.
 */
@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  async calculate(dto: CalculatePriceDto, currency: string): Promise<PriceBreakdown> {
    const publicationDate = new Date(dto.publicationDate);
    const editionIds = dto.lines.map((l) => l.editionId);

    const editions = await this.prisma.publicationEdition.findMany({
      where: { id: { in: editionIds } },
      select: {
        id: true,
        editionName: true,
        publication: { select: { name: true } },
        rateCards: {
          // The version in force on the publication date: the highest version
          // that had taken effect by then.
          //
          // Resolved this way rather than by an `effectiveTo` window because
          // publishing a revision must not require writing to the previous row.
          // Rate cards are append-only (I-3), and a booking made under v1 has to
          // reprice identically forever (I-4).
          where: {
            status: { not: 'DRAFT' },
            effectiveFrom: { lte: publicationDate },
          },
          orderBy: { version: 'desc' },
          take: 1,
          select: { id: true, sellingRate: true, rateRules: true },
        },
      },
    });

    const byId = new Map(editions.map((e) => [e.id, e]));

    const lines: PricingLineInput[] = dto.lines.map((line) => {
      const edition = byId.get(line.editionId);
      if (!edition) throw new EditionNotBookableError(line.editionId, 'edition not found');

      const rateCard = edition.rateCards[0];
      // SRS §2.5: a partner with no active rate card cannot receive bookings.
      if (!rateCard) {
        throw new EditionNotBookableError(
          line.editionId,
          `no active rate card for ${dto.publicationDate}`,
        );
      }

      const rules = rateCard.rateRules;
      const premiumRules: RateRule[] = [];

      const colourRule = rules.find(
        (r) => r.category === RuleCategory.COLOUR && r.code === `colour:${dto.colour}`,
      );
      // Strict, for the same reason as position below: silently omitting a
      // 4-colour multiplier undercharges the booking with nothing in the
      // breakdown to show why. Absent configuration is an error, not "free".
      if (!colourRule) {
        throw new EditionNotBookableError(
          line.editionId,
          `colour "${dto.colour}" is not configured on the active rate card`,
        );
      }
      premiumRules.push(toRateRule(colourRule));

      if (line.position) {
        const positionRule = rules.find(
          (r) => r.category === RuleCategory.POSITION && r.code === `position:${line.position}`,
        );
        // An unknown position must not silently price as "Any Page" — that would
        // undercharge for a premium slot with no trace of why.
        if (!positionRule) {
          throw new EditionNotBookableError(
            line.editionId,
            `position "${line.position}" is not configured on the active rate card`,
          );
        }
        premiumRules.push(toRateRule(positionRule));
      }

      return {
        outletId: edition.id,
        outletName: `${edition.publication.name} — ${edition.editionName}`,
        rateCardId: rateCard.id,
        baseRate: rateCard.sellingRate.toFixed(2),
        params: { widthCm: line.widthCm, heightCm: line.heightCm },
        premiumRules,
      };
    });

    const taxRules = await this.prisma.taxRule.findMany({
      where: {
        isActive: true,
        effectiveFrom: { lte: publicationDate },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: publicationDate } }],
      },
      orderBy: { code: 'asc' },
    });

    return calculatePrice({
      currency,
      medium: 'PRINT',
      lines,
      creativeFee: dto.creativeFee,
      taxRules: taxRules.map(toRateRule),
    });
  }
}

interface RuleRow {
  code: string;
  label: string;
  kind: 'PERCENT' | 'MULTIPLIER' | 'FIXED';
  value: { toFixed(dp: number): string };
}

/** Master-data row -> engine rule. Decimal is stringified, never numberified (I-7). */
function toRateRule(row: RuleRow): RateRule {
  return { code: row.code, label: row.label, kind: row.kind, value: row.value.toFixed(4) };
}
