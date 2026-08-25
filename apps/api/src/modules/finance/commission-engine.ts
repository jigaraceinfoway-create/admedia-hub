import { Decimal } from 'decimal.js';
import type { CommissionModel } from '@prisma/client';

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

export interface Slab {
  readonly minAmount: string;
  readonly maxAmount: string | null;
  readonly percentage: string;
}

export interface CommissionInput {
  readonly model: CommissionModel;
  /** Percentage (PERCENTAGE), flat amount (FIXED), ignored for MARGIN/SLAB. */
  readonly value: string;
  readonly sellingPrice: string;
  readonly partnerCost: string;
  readonly slabs?: readonly Slab[];
}

export interface CommissionResult {
  readonly commission: string;
  readonly partnerPayable: string;
}

export class CommissionError extends Error {}

/**
 * Commission computation (FR-COM-01).
 *
 * Pure and Decimal-only, like the pricing engine, and for the same reason: this
 * decides what a media partner actually gets paid, so it must be exhaustively
 * testable and free of floating point.
 *
 * partnerPayable = sellingPrice − commission, floored at zero. A negative
 * payable would mean invoicing the partner, which is never the intent of a
 * commission rule.
 */
export function computeCommission(input: CommissionInput): CommissionResult {
  const selling = new Decimal(input.sellingPrice);
  const cost = new Decimal(input.partnerCost);

  if (selling.isNegative()) throw new CommissionError('sellingPrice must not be negative');

  let commission: Decimal;

  switch (input.model) {
    case 'PERCENTAGE':
      commission = selling.times(new Decimal(input.value)).dividedBy(100);
      break;

    case 'FIXED':
      commission = new Decimal(input.value);
      break;

    case 'MARGIN':
      // The portal keeps the spread between what it charges and what it pays.
      commission = selling.minus(cost);
      break;

    case 'SLAB': {
      if (!input.slabs?.length) throw new CommissionError('SLAB model requires configured slabs');
      const band = input.slabs.find((s) => {
        const min = new Decimal(s.minAmount);
        const max = s.maxAmount === null ? null : new Decimal(s.maxAmount);
        // Half-open bands, matching the approval matrix, so a value sitting
        // exactly on a boundary lands in the higher band deterministically.
        return selling.greaterThanOrEqualTo(min) && (max === null || selling.lessThan(max));
      });
      if (!band) throw new CommissionError(`No commission slab covers ${input.sellingPrice}`);
      commission = selling.times(new Decimal(band.percentage)).dividedBy(100);
      break;
    }

    default: {
      const unknown: never = input.model;
      throw new CommissionError(`Unknown commission model "${String(unknown)}"`);
    }
  }

  commission = commission.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (commission.isNegative()) commission = new Decimal(0);
  if (commission.greaterThan(selling)) commission = selling;

  const payable = selling.minus(commission).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return { commission: commission.toFixed(2), partnerPayable: payable.toFixed(2) };
}
