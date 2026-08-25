import { Decimal } from 'decimal.js';
import { PRINT_COLOURS } from '@app/types';

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

/**
 * The rules a rate-card revision must satisfy, in one place.
 *
 * Two callers need these: publishing one revision from the admin screen, and
 * importing many from a spreadsheet (FR-PRC-04). They must agree exactly — an
 * import that accepts what the form rejects is a way to get a bad rate into
 * production by choosing a different door.
 *
 * Pure, so the import can collect every problem across every row before
 * anything is written, while the single-edition path throws on the first.
 */

export type RevisionProblemCode =
  | 'SELLING_BELOW_COST'
  | 'NON_POSITIVE_RATE'
  | 'BACKDATED'
  | 'DUPLICATE_RULE'
  | 'MISSING_COLOUR';

export interface RevisionProblem {
  readonly code: RevisionProblemCode;
  readonly message: string;
}

export interface RevisionRule {
  readonly code: string;
  readonly label: string;
  readonly category: string;
  readonly kind: string;
  readonly value: string;
}

export interface RevisionCheckInput {
  readonly procurementRate: string;
  readonly sellingRate: string;
  /** ISO date the revision takes effect. */
  readonly effectiveFrom: string;
  /** ISO date of the version being superseded, or null for a first version. */
  readonly currentEffectiveFrom: string | null;
  readonly rules: readonly RevisionRule[];
}

/** Colour codes the pricing engine looks up by exact match. */
export const REQUIRED_COLOUR_CODES: readonly string[] = PRINT_COLOURS.map((c) => `colour:${c}`);

export function checkRevision(input: RevisionCheckInput): RevisionProblem[] {
  const problems: RevisionProblem[] = [];
  const selling = new Decimal(input.sellingRate);
  const procurement = new Decimal(input.procurementRate);

  if (selling.lessThanOrEqualTo(0)) {
    problems.push({ code: 'NON_POSITIVE_RATE', message: 'selling rate must be greater than zero' });
  }
  if (selling.lessThan(procurement)) {
    // Every booking under this rate would lose money — a typo, not a strategy.
    problems.push({
      code: 'SELLING_BELOW_COST',
      message: `selling rate ${input.sellingRate} is below the procurement rate ${input.procurementRate}`,
    });
  }

  if (input.currentEffectiveFrom && input.effectiveFrom < input.currentEffectiveFrom) {
    // Versions resolve as "highest version effective on or before the booking
    // date", so a back-dated revision is unreachable at best and reprices
    // history at worst.
    problems.push({
      code: 'BACKDATED',
      message: `effective date must be on or after the current version's date (${input.currentEffectiveFrom})`,
    });
  }

  const codes = input.rules.map((r) => r.code);
  const duplicate = codes.find((c, i) => codes.indexOf(c) !== i);
  if (duplicate) {
    // Would otherwise surface as an opaque unique-constraint violation.
    problems.push({
      code: 'DUPLICATE_RULE',
      message: `rule code "${duplicate}" appears more than once`,
    });
  }

  // A card that cannot price a colour cannot sell that colour at all; the
  // engine refuses the booking rather than charging the mono rate (I-7).
  const colourCodes = new Set(
    input.rules.filter((r) => r.category === 'COLOUR').map((r) => r.code),
  );
  const missing = REQUIRED_COLOUR_CODES.filter((code) => !colourCodes.has(code));
  if (missing.length > 0) {
    problems.push({
      code: 'MISSING_COLOUR',
      message: `every colour must have a rule; missing ${missing.join(', ')}`,
    });
  }

  return problems;
}
