export class BookingAccessDeniedError extends Error {
  constructor(readonly bookingId: string) {
    // Deliberately identical wording to "not found": telling a partner that a
    // booking exists but is not theirs still leaks that it exists (I-1).
    super('Booking not found');
    this.name = 'BookingAccessDeniedError';
  }
}
