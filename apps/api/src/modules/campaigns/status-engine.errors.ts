import { BookingStatus } from '@prisma/client';

/** Domain error. The exception filter maps this to HTTP; the service never throws HTTP. */
export class InvalidStatusTransitionError extends Error {
  constructor(
    readonly from: BookingStatus,
    readonly to: BookingStatus,
  ) {
    super(`Booking cannot move from ${from} to ${to}`);
    this.name = 'InvalidStatusTransitionError';
  }
}

export class BookingNotFoundError extends Error {
  constructor(readonly bookingId: string) {
    super(`Booking ${bookingId} not found`);
    this.name = 'BookingNotFoundError';
  }
}

/** Raised when another writer moved the booking between our read and our write. */
export class ConcurrentStatusChangeError extends Error {
  constructor(readonly bookingId: string) {
    super(`Booking ${bookingId} was modified concurrently; retry the transition`);
    this.name = 'ConcurrentStatusChangeError';
  }
}
