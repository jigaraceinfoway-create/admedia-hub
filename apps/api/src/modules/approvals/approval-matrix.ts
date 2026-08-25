import { Decimal } from 'decimal.js';
import type { ApprovalThreshold, UserRole } from '@prisma/client';

/**
 * Route a value to the tier that must approve it (FR-APR-03).
 *
 * Pure, so the boundary behaviour is exhaustively testable without a database.
 * Bands are [minValue, maxValue) — half-open, so a value exactly on a boundary
 * belongs to the higher tier. That matters: US-ADM-01 puts 7% above the 5%
 * Sales Manager ceiling, and a 5.00% discount must escalate, not squeak under.
 *
 * The thresholds themselves are master data (I-10); SRS §9.2 lists the
 * percentages as unconfirmed, so they are seeded as labelled defaults.
 */
export function resolveApproverRole(
  thresholds: readonly Pick<ApprovalThreshold, 'minValue' | 'maxValue' | 'approverRole'>[],
  value: Decimal,
): UserRole | null {
  for (const t of thresholds) {
    const min = new Decimal(t.minValue.toString());
    const max = t.maxValue === null ? null : new Decimal(t.maxValue.toString());
    const atOrAboveMin = value.greaterThanOrEqualTo(min);
    const belowMax = max === null || value.lessThan(max);
    if (atOrAboveMin && belowMax) return t.approverRole;
  }
  return null;
}
