import { Decimal } from 'decimal.js';

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

/**
 * Cancellation and refund arithmetic (FR-CAN-01, SRS §3.10).
 *
 * Pure and Decimal-only, like the pricing and commission engines, and for the
 * same reason: this decides how much money goes back to an advertiser, so it
 * must be reproducible to the paisa and exhaustively testable without a
 * database.
 *
 *   net refund = gross − media cancellation charge − creative charge − portal fee
 *
 * Every charge is derived from configured policy (I-10); nothing here embeds a
 * percentage of its own.
 */

export class RefundCalculationError extends Error {}

export interface CancellationPolicy {
  /**
   * Media owner's cancellation charge as a percentage of gross, banded by how
   * many days remain before publication. Bands are half-open [minDays, maxDays)
   * counting DOWN from the publication date, matching the approval matrix.
   */
  readonly mediaBands: readonly {
    readonly minDaysBefore: number;
    readonly maxDaysBefore: number | null;
    readonly percentage: string;
  }[];
  /** Portal's own cancellation fee, as a percentage of gross. */
  readonly portalFeePercentage: string;
}

export interface RefundInput {
  readonly grossAmount: string;
  /** Whole days between cancellation and the scheduled publication date. */
  readonly daysBeforePublication: number;
  /** Creative production already incurred — non-refundable once the work is done. */
  readonly creativeChargeIncurred: string;
  readonly policy: CancellationPolicy;
}

export interface RefundBreakdown {
  readonly grossAmount: string;
  readonly mediaCancellationCharge: string;
  readonly creativeCharge: string;
  readonly portalCancellationFee: string;
  readonly netRefundAmount: string;
  /** Which policy band applied, for the credit note and the audit trail. */
  readonly appliedBand: string;
}

function round(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function calculateRefund(input: RefundInput): RefundBreakdown {
  const gross = new Decimal(input.grossAmount);
  if (gross.isNegative()) throw new RefundCalculationError('grossAmount must not be negative');
  if (!Number.isInteger(input.daysBeforePublication)) {
    throw new RefundCalculationError('daysBeforePublication must be a whole number of days');
  }

  // A cancellation after the publication date is not a cancellation — the ad
  // ran. Refusing here stops a late request quietly refunding at the mildest band.
  if (input.daysBeforePublication < 0) {
    throw new RefundCalculationError(
      'cannot cancel a booking whose publication date has already passed',
    );
  }

  const band = input.policy.mediaBands.find((b) => {
    const atOrAbove = input.daysBeforePublication >= b.minDaysBefore;
    const below = b.maxDaysBefore === null || input.daysBeforePublication < b.maxDaysBefore;
    return atOrAbove && below;
  });
  if (!band) {
    throw new RefundCalculationError(
      `No cancellation band configured for ${input.daysBeforePublication} days before publication`,
    );
  }

  const mediaCharge = round(gross.times(new Decimal(band.percentage)).dividedBy(100));
  const portalFee = round(gross.times(new Decimal(input.policy.portalFeePercentage)).dividedBy(100));
  const creativeCharge = round(new Decimal(input.creativeChargeIncurred));
  if (creativeCharge.isNegative()) {
    throw new RefundCalculationError('creativeChargeIncurred must not be negative');
  }

  const deductions = mediaCharge.plus(creativeCharge).plus(portalFee);
  // Deductions can legitimately exceed gross on a very late cancellation with
  // heavy creative work. The refund floors at zero rather than inverting into
  // a bill the advertiser never agreed to.
  const net = Decimal.max(gross.minus(deductions), new Decimal(0));

  return {
    grossAmount: round(gross).toFixed(2),
    mediaCancellationCharge: mediaCharge.toFixed(2),
    creativeCharge: creativeCharge.toFixed(2),
    portalCancellationFee: portalFee.toFixed(2),
    netRefundAmount: round(net).toFixed(2),
    appliedBand:
      band.maxDaysBefore === null
        ? `${band.minDaysBefore}+ days before publication @ ${band.percentage}%`
        : `${band.minDaysBefore}-${band.maxDaysBefore} days before publication @ ${band.percentage}%`,
  };
}
