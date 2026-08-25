import type { MediaType, PriceBreakdown, PriceComponent, PriceLineItem } from '@app/types';
import { Decimal, ZERO, format, roundMoney, toDecimal } from './money';
import { applyRule, describeRule, type RateRule } from './rules';
import { PricingInputError, strategyFor } from './strategies';

/** One outlet (publication edition / channel / station) within a booking. */
export interface PricingLineInput {
  readonly outletId: string;
  readonly outletName: string;
  /** Rate card in force at booking time. Locked onto the booking item (I-4). */
  readonly rateCardId: string;
  /** Base rate per unit, from that rate card. */
  readonly baseRate: string;
  /** Medium-specific parameters, e.g. { widthCm, heightCm } for Print. */
  readonly params: Record<string, unknown>;
  /** Position, colour and date premiums resolved from master data (I-10). */
  readonly premiumRules?: readonly RateRule[];
  /** Volume or negotiated discounts, applied to this line's subtotal. */
  readonly discountRules?: readonly RateRule[];
}

export interface PricingInput {
  readonly currency: string;
  readonly medium: MediaType;
  readonly lines: readonly PricingLineInput[];
  /** Creative production charge, if the advertiser requested design. */
  readonly creativeFee?: string;
  /** Portal service fee rules, applied after discount. */
  readonly serviceFeeRules?: readonly RateRule[];
  /** GST or other tax rules. Rate is configuration — SRS §9.2 is unconfirmed. */
  readonly taxRules?: readonly RateRule[];
}

export class PricingReconciliationError extends Error {}

function sum(values: readonly Decimal[]): Decimal {
  return values.reduce((acc, v) => acc.plus(v), ZERO);
}

/** Resolve a rule set against a base, rounding each contribution individually.
 *
 * Rounding per component (rather than once at the end) is what makes the
 * displayed breakdown add up to the displayed total exactly. It also keeps a
 * split tax like CGST+SGST reconciling against a combined rate.
 */
function resolveComponents(
  rules: readonly RateRule[] | undefined,
  base: Decimal,
): { components: PriceComponent[]; total: Decimal } {
  const components: PriceComponent[] = [];
  const amounts: Decimal[] = [];
  for (const rule of rules ?? []) {
    const amount = roundMoney(applyRule(rule, base));
    amounts.push(amount);
    components.push({
      code: rule.code,
      label: rule.label,
      rule: describeRule(rule),
      amount: format(amount),
    });
  }
  return { components, total: sum(amounts) };
}

/** The components the total must reconcile against (I-7). */
export interface ReconciliationParts {
  readonly baseAmount: Decimal;
  readonly premiumTotal: Decimal;
  readonly creativeFee: Decimal;
  readonly discount: Decimal;
  readonly serviceFee: Decimal;
  readonly tax: Decimal;
  readonly total: Decimal;
}

/**
 * Defensive reconciliation guard.
 *
 * Exported and taking its parts explicitly so it is directly testable: inside
 * `calculatePrice` this is unreachable by construction, and a guard that cannot
 * be exercised is a guard nobody can trust. If it ever fires, the breakdown
 * shown to the advertiser disagrees with the amount charged — refuse to return
 * a price rather than ship the discrepancy.
 */
export function assertReconciles(parts: ReconciliationParts): void {
  const expected = parts.baseAmount
    .plus(parts.premiumTotal)
    .plus(parts.creativeFee)
    .minus(parts.discount)
    .plus(parts.serviceFee)
    .plus(parts.tax);
  if (!parts.total.equals(expected)) {
    throw new PricingReconciliationError(
      `Price failed to reconcile: total ${parts.total.toFixed()} != ${expected.toFixed()}`,
    );
  }
}

/**
 * Compute a full price breakdown.
 *
 * Pure and stateless: no database, no clock, no I/O. Identical inputs always
 * produce identical output, which is what makes this exhaustively testable and
 * lets the same code serve both live UI recalculation and booking persistence
 * (AGENTS.md §3.6). It is also the component where a bug costs real money.
 *
 * Formula (FR-PRC-01):
 *   total = base + premiums + creativeFee − discount + serviceFee + tax
 */
export function calculatePrice(input: PricingInput): PriceBreakdown {
  if (!input.currency || input.currency.trim() === '') {
    throw new PricingInputError('currency is required — every amount carries its currency (I-7)');
  }
  if (input.lines.length === 0) {
    throw new PricingInputError('a booking must contain at least one line item');
  }

  const strategy = strategyFor(input.medium);

  const lineItems: PriceLineItem[] = [];
  const lineBases: Decimal[] = [];
  const linePremiums: Decimal[] = [];
  const lineDiscounts: Decimal[] = [];

  for (const line of input.lines) {
    const quantity = strategy.quantity(line.params);
    const rate = toDecimal(line.baseRate, `baseRate for outlet ${line.outletId}`);
    if (rate.isNegative()) {
      throw new PricingInputError(`baseRate for outlet ${line.outletId} must not be negative`);
    }

    // Single rounding boundary for the line base; premiums derive from the
    // rounded base so the advertiser can reproduce every figure shown.
    const baseAmount = roundMoney(rate.times(quantity));
    const premiums = resolveComponents(line.premiumRules, baseAmount);
    const subtotal = baseAmount.plus(premiums.total);
    const discounts = resolveComponents(line.discountRules, subtotal);

    if (discounts.total.greaterThan(subtotal)) {
      throw new PricingInputError(
        `discount on outlet ${line.outletId} exceeds its subtotal — a line total may not go negative`,
      );
    }

    const lineTotal = subtotal.minus(discounts.total);

    lineBases.push(baseAmount);
    linePremiums.push(premiums.total);
    lineDiscounts.push(discounts.total);

    lineItems.push({
      outletId: line.outletId,
      outletName: line.outletName,
      rateCardId: line.rateCardId,
      quantity: `${quantity.toFixed()} ${strategy.unit}`,
      baseAmount: format(baseAmount),
      premiums: premiums.components,
      discount: format(discounts.total),
      lineTotal: format(lineTotal),
    });
  }

  const baseAmount = sum(lineBases);
  const premiumTotal = sum(linePremiums);
  const discount = sum(lineDiscounts);
  const creativeFee = roundMoney(toDecimal(input.creativeFee ?? '0', 'creativeFee'));
  if (creativeFee.isNegative()) throw new PricingInputError('creativeFee must not be negative');

  const preFee = baseAmount.plus(premiumTotal).plus(creativeFee).minus(discount);
  const serviceFee = resolveComponents(input.serviceFeeRules, preFee);
  const taxableAmount = preFee.plus(serviceFee.total);
  const tax = resolveComponents(input.taxRules, taxableAmount);
  const total = taxableAmount.plus(tax.total);

  assertReconciles({
    baseAmount,
    premiumTotal,
    creativeFee,
    discount,
    serviceFee: serviceFee.total,
    tax: tax.total,
    total,
  });

  return {
    currency: input.currency,
    lineItems,
    baseAmount: format(baseAmount),
    premiumTotal: format(premiumTotal),
    creativeFee: format(creativeFee),
    discount: format(discount),
    serviceFee: format(serviceFee.total),
    taxableAmount: format(taxableAmount),
    tax: format(tax.total),
    taxRules: tax.components,
    total: format(total),
  };
}
