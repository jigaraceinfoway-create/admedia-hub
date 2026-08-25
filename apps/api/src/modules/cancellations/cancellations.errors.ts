export class BookingNotCancellableError extends Error {
  constructor(status: string) {
    super(`A booking in status ${status} cannot be cancelled`);
    this.name = 'BookingNotCancellableError';
  }
}

export class RefundNotApprovedError extends Error {
  constructor() {
    super('This refund has not been approved yet');
    this.name = 'RefundNotApprovedError';
  }
}

export class RefundAlreadyProcessedError extends Error {
  constructor() {
    super('This refund has already been processed');
    this.name = 'RefundAlreadyProcessedError';
  }
}

export class NoCancellationPolicyError extends Error {
  constructor() {
    super('No cancellation policy is configured');
    this.name = 'NoCancellationPolicyError';
  }
}
