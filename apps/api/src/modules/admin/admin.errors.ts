export class RateCardEffectiveDateError extends Error {
  constructor(latestFrom: string) {
    // Rate cards are resolved by "highest version effective on or before the
    // booking date". A revision dated earlier than the version it supersedes
    // would be unreachable, and worse, could silently reprice history.
    super(
      `A revision must take effect on or after the current version's date (${latestFrom}).`,
    );
    this.name = 'RateCardEffectiveDateError';
  }
}

export class NoCurrentRateCardError extends Error {
  constructor(editionId: string) {
    super(`Edition ${editionId} has no rate card to revise; create the first version instead`);
    this.name = 'NoCurrentRateCardError';
  }
}

export class InvalidRateError extends Error {
  constructor(reason: string) {
    super(`Invalid rate: ${reason}`);
    this.name = 'InvalidRateError';
  }
}

/**
 * A banded set (approval tiers, cancellation bands, commission slabs) that
 * does not tile its range. Every problem is reported at once so the set can be
 * fixed in one pass.
 */
export class InvalidBandSetError extends Error {
  constructor(
    readonly noun: string,
    readonly problems: { index: number; message: string }[],
  ) {
    super(`Invalid ${noun} set: ${problems.map((p) => `row ${p.index + 1}: ${p.message}`).join(' ')}`);
    this.name = 'InvalidBandSetError';
  }
}

/** Master data referenced by something that would break if it changed. */
export class MasterDataInUseError extends Error {
  constructor(what: string, reason: string) {
    super(`${what} cannot be changed: ${reason}`);
    this.name = 'MasterDataInUseError';
  }
}

export class MasterDataNotFoundError extends Error {
  constructor(what: string, key: string) {
    super(`${what} "${key}" does not exist`);
    this.name = 'MasterDataNotFoundError';
  }
}

/** The uploaded file is not a workbook we can read, or its contents are unusable. */
export class InvalidWorkbookError extends Error {
  constructor(reason: string) {
    super(`Cannot import: ${reason}`);
    this.name = 'InvalidWorkbookError';
  }
}

/**
 * The bytes sent to commit are not the bytes that were previewed.
 *
 * The admin approved a specific report. Applying a different file against that
 * approval would publish rates nobody reviewed.
 */
export class ImportChangedError extends Error {
  constructor() {
    super(
      'The file changed since it was previewed. Review the new preview before importing; nothing was changed.',
    );
    this.name = 'ImportChangedError';
  }
}
