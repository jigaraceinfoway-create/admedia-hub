/**
 * Catalogue contracts shared by the API and the web app.
 *
 * Defined once here so the two sides cannot drift (AGENTS.md §3.6). Note what
 * is absent: no procurement rate, no partner cost, no margin. The advertiser-
 * facing shape has no field for them, so they cannot leak by accident (I-2).
 */
export interface EditionSummary {
  readonly id: string;
  readonly publicationName: string;
  readonly editionName: string;
  readonly city: string;
  readonly language: string;
  readonly circulation: number;
  /** Local time HH:MM after which the next available date applies (FR-PRT-06). */
  readonly submissionCutoff: string;
  readonly hasActiveRateCard: boolean;
}

/** Cursor-paginated envelope used by every list endpoint (AGENTS.md §3.6). */
export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}
