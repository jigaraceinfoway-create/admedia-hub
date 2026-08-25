import { Decimal, toDecimal } from './money';

/**
 * A configurable pricing rule. Every premium, multiplier, fee and tax rate in the
 * system arrives as one of these, loaded from master data — a literal like 0.25
 * for a Page-3 premium in application code is a defect (I-10, FR-PRT-04).
 */
export interface RateRule {
  /** Stable identifier, e.g. "position:FRONT_PAGE" or "colour:FOUR_COLOUR". */
  readonly code: string;
  /** Human label for the breakdown the advertiser sees. */
  readonly label: string;
  readonly kind: RuleKind;
  /** Rule value as a decimal string: 25 for PERCENT, 1.5 for MULTIPLIER, 500 for FIXED. */
  readonly value: string;
}

export const RULE_KINDS = ['PERCENT', 'MULTIPLIER', 'FIXED'] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

export class PricingRuleError extends Error {}

/**
 * Resolve a rule to the amount it contributes, given the base it applies to.
 *
 * All three kinds resolve to an ADDITIVE contribution. That is deliberate: an
 * additive breakdown is order-independent and sums exactly to the total, which
 * is what makes the arithmetic reconcilable and the engine exhaustively testable.
 * A "1.5x" multiplier configured by an admin therefore shows up as +50% of base.
 */
export function applyRule(rule: RateRule, base: Decimal): Decimal {
  const value = toDecimal(rule.value, `rule ${rule.code} value`);
  switch (rule.kind) {
    case 'PERCENT':
      return base.times(value).dividedBy(100);
    case 'MULTIPLIER':
      return base.times(value.minus(1));
    case 'FIXED':
      return value;
    default: {
      // Exhaustiveness guard: an unknown rule kind must fail loudly rather than
      // silently pricing at zero.
      const unknown: never = rule.kind;
      throw new PricingRuleError(`Unknown rule kind "${String(unknown)}" on rule ${rule.code}`);
    }
  }
}

/** Describe the rule for the audit trail / advertiser-facing breakdown. */
export function describeRule(rule: RateRule): string {
  switch (rule.kind) {
    case 'PERCENT':
      return `${rule.value}%`;
    case 'MULTIPLIER':
      return `${rule.value}x`;
    case 'FIXED':
      return `flat ${rule.value}`;
    default: {
      const unknown: never = rule.kind;
      throw new PricingRuleError(`Unknown rule kind "${String(unknown)}"`);
    }
  }
}
