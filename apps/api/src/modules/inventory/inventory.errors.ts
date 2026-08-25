export class PageFullError extends Error {
  constructor(
    readonly position: string,
    readonly date: string,
    readonly requiredCcm: string,
    readonly remainingCcm: string,
  ) {
    super(
      `${position.replace(/_/g, ' ')} on ${date} has ${remainingCcm} column-cm left but this ad needs ${requiredCcm}. ` +
        'Choose another date, position or a smaller size.',
    );
    this.name = 'PageFullError';
  }
}

export class AdExceedsPageError extends Error {
  constructor(reason: string) {
    // Distinct from PageFullError: no date or position will ever accommodate
    // this ad, so "try another date" would be misleading advice.
    super(`This advertisement cannot fit the page: ${reason}`);
    this.name = 'AdExceedsPageError';
  }
}

export class SubmissionCutoffPassedError extends Error {
  constructor(
    readonly deadline: string,
    readonly nextAvailableDate: string,
  ) {
    super(
      `The submission cut-off for this date passed at ${deadline}. ` +
        `The next date you can book is ${nextAvailableDate}.`,
    );
    this.name = 'SubmissionCutoffPassedError';
  }
}

export class DateBlockedError extends Error {
  constructor(
    readonly date: string,
    readonly reason: string,
  ) {
    super(`${date} is not available for booking: ${reason}`);
    this.name = 'DateBlockedError';
  }
}

export class NoPageProfileError extends Error {
  constructor(editionId: string) {
    // Without geometry we cannot compute capacity, and guessing it would mean
    // silently overselling or under-selling the page.
    super(`Edition ${editionId} has no page profile configured; capacity is unknown`);
    this.name = 'NoPageProfileError';
  }
}

export class ConcurrentBookingError extends Error {
  constructor() {
    super('That space was taken while your booking was being confirmed. Please try again.');
    this.name = 'ConcurrentBookingError';
  }
}
