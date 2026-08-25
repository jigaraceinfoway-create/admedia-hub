/**
 * Money formatting lives here and nowhere else (AGENTS.md §3.6).
 *
 * The input is a decimal STRING from the API. It is handed straight to Intl,
 * which parses it once for display — it is never turned into a JS number for
 * arithmetic, because the UI does no arithmetic on money at all. Every figure
 * shown comes from the pricing engine's breakdown.
 */
export function formatINR(amount: string, currency = 'INR'): string {
  // Number('') and Number('   ') are 0, not NaN — without this guard a missing
  // amount would render as a confident "₹0.00" on an invoice.
  if (typeof amount !== 'string' || amount.trim() === '') return `${currency} —`;
  const parsed = Number(amount);
  if (!Number.isFinite(parsed)) return `${currency} —`;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(parsed);
}

export function formatCirculation(value: number): string {
  return new Intl.NumberFormat('en-IN').format(value);
}
