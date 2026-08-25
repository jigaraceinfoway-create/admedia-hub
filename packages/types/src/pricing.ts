/**
 * Pricing engine wire contract.
 *
 * Money crosses the wire as a decimal STRING, never a JS number (I-7). Parsing a
 * money field with JSON.parse would silently produce a float; every consumer must
 * hand these to a Decimal type instead.
 */
export type Money = string;

/** Why a premium applied. Sourced from a rate rule so the breakdown is auditable. */
export interface PriceComponent {
  /** Master-data rule that produced this line, e.g. "position:FRONT_PAGE". */
  readonly code: string;
  readonly label: string;
  /** Multiplier or additive rule value as configured, for display and audit. */
  readonly rule: string;
  readonly amount: Money;
}

/** One outlet's contribution to a multi-publication booking (FR-PRT-02). */
export interface PriceLineItem {
  readonly outletId: string;
  readonly outletName: string;
  readonly rateCardId: string;
  /** Area in sq.cm for Print; spots / impressions / seconds for other media. */
  readonly quantity: string;
  readonly baseAmount: Money;
  readonly premiums: readonly PriceComponent[];
  readonly discount: Money;
  readonly lineTotal: Money;
}

/**
 * Full itemised breakdown — never a bare number (AGENTS.md §3.6). The advertiser
 * sees this; support and audit reconstruct the price from it.
 */
export interface PriceBreakdown {
  readonly currency: string;
  readonly lineItems: readonly PriceLineItem[];
  readonly baseAmount: Money;
  readonly premiumTotal: Money;
  readonly creativeFee: Money;
  readonly discount: Money;
  readonly serviceFee: Money;
  readonly taxableAmount: Money;
  readonly tax: Money;
  readonly taxRules: readonly PriceComponent[];
  /** base + premiums + creativeFee − discount + serviceFee + tax */
  readonly total: Money;
}
