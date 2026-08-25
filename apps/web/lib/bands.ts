/**
 * Banded master data in the browser — approval tiers, cancellation charges,
 * commission slabs.
 *
 * This mirrors apps/api/src/modules/admin/bands.ts on purpose. It exists so an
 * admin sees a gap while they are looking at the rows that caused it, rather
 * than as a rejected save; the server check is the one that enforces it. The
 * two must agree, or the form blocks saves the server would accept.
 */

export interface BandRow {
  min: string;
  max: string | null;
  /** The band's payload — a percentage, or an approver role. */
  value: string;
  label?: string;
}

export interface BandProblem {
  index: number;
  message: string;
}

/** Same rules as the server: start at the floor, no gaps, no overlaps, open top. */
export function findBandProblems(rows: BandRow[], noun = 'band'): BandProblem[] {
  if (rows.length === 0) return [{ index: 0, message: `At least one ${noun} is required.` }];

  const problems: BandProblem[] = [];
  const ordered = rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => Number(a.row.min) - Number(b.row.min));

  let previous: { row: BandRow; index: number } | null = null;
  for (const entry of ordered) {
    if (previous === null) {
      if (Number(entry.row.min) !== 0) {
        problems.push({ index: entry.index, message: `The lowest ${noun} must start at 0.` });
      }
    } else if (previous.row.max === null || previous.row.max === '') {
      problems.push({
        index: previous.index,
        message: `Only the highest ${noun} may be open-ended.`,
      });
    } else if (Number(previous.row.max) !== Number(entry.row.min)) {
      problems.push({
        index: previous.index,
        message:
          Number(previous.row.max) < Number(entry.row.min)
            ? `Gap: nothing covers ${previous.row.max} to ${entry.row.min}.`
            : `Overlap with the next ${noun}, which starts at ${entry.row.min}.`,
      });
    }
    previous = entry;
  }

  if (previous && previous.row.max !== null && previous.row.max !== '') {
    problems.push({
      index: previous.index,
      message: `The highest ${noun} must be open-ended, or values above ${previous.row.max} match nothing.`,
    });
  }
  return problems;
}
