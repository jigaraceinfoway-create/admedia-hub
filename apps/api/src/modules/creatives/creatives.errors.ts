export class CreativeRequestExistsError extends Error {
  constructor(bookingId: string) {
    super(`Booking ${bookingId} already has a creative request`);
    this.name = 'CreativeRequestExistsError';
  }
}

export class CreativeVersionImmutableError extends Error {
  constructor() {
    super('A locked creative version cannot be modified — create a new version instead');
    this.name = 'CreativeVersionImmutableError';
  }
}

export class CreativeNotFoundError extends Error {
  constructor() {
    super('Creative not found');
    this.name = 'CreativeNotFoundError';
  }
}

export class CreativeNotLockedError extends Error {
  constructor(readonly versionId: string) {
    super(`Creative version ${versionId} is not Locked; a Release Order may not reference it`);
    this.name = 'CreativeNotLockedError';
  }
}

export class UnsupportedCreativeFormatError extends Error {
  constructor(mimeType: string) {
    // FR-CRE-01 fixes the accepted list; naming the type makes the rejection
    // actionable rather than mysterious.
    super(
      `"${mimeType}" is not an accepted creative format. ` +
        'Accepted: PDF, JPG, PNG, PSD, AI, MP4, MOV, MP3, WAV.',
    );
    this.name = 'UnsupportedCreativeFormatError';
  }
}
