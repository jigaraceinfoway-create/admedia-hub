/**
 * SLA status derivation (FR-TSK-02).
 *
 * Pure and clock-injected: this system is full of cut-offs and SLA windows, and
 * a function that reads `Date.now()` internally cannot be tested for the
 * boundary that matters (AGENTS.md §5.2).
 */
export const SLA_STATES = ['GREEN', 'AMBER', 'RED'] as const;
export type SlaState = (typeof SLA_STATES)[number];

export interface SlaInput {
  readonly createdAt: Date;
  readonly dueAt: Date;
  readonly now: Date;
  /** Fraction of the window at which the task turns Amber, e.g. 0.75. */
  readonly amberAtRatio: number;
  /** A completed task is judged on when it finished, not on the current time. */
  readonly completedAt?: Date | null;
}

export class SlaError extends Error {}

export function deriveSlaState(input: SlaInput): SlaState {
  const { createdAt, dueAt, amberAtRatio } = input;
  const windowMs = dueAt.getTime() - createdAt.getTime();
  if (windowMs <= 0) throw new SlaError('dueAt must be after createdAt');
  if (amberAtRatio <= 0 || amberAtRatio >= 1) {
    throw new SlaError('amberAtRatio must be between 0 and 1 exclusive');
  }

  // A finished task is scored against its completion time. Judging it against
  // "now" would turn every historical task red as the clock moves on.
  const reference = input.completedAt ?? input.now;
  const elapsedMs = reference.getTime() - createdAt.getTime();

  if (reference.getTime() > dueAt.getTime()) return 'RED';
  if (elapsedMs >= windowMs * amberAtRatio) return 'AMBER';
  return 'GREEN';
}

/** Whole hours remaining, negative once breached. For display and sorting. */
export function hoursRemaining(dueAt: Date, now: Date): number {
  return Math.floor((dueAt.getTime() - now.getTime()) / 3_600_000);
}
