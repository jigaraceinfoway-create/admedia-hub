/**
 * Retained for the exception filter's import surface, and as the record of a
 * constraint that no longer exists: Release Orders are now issued per
 * (booking, partner), so a booking spanning several partners simply produces
 * several ROs instead of being refused.
 */
export class MultiPartnerBookingError extends Error {
  constructor(
    readonly bookingId: string,
    readonly partners: readonly string[],
  ) {
    super(`Booking ${bookingId} spans ${partners.length} media partners`);
    this.name = 'MultiPartnerBookingError';
  }
}
