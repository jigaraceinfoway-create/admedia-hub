export class PaymentAmountMismatchError extends Error {
  constructor() {
    super('Payment amount does not match the booking total');
    this.name = 'PaymentAmountMismatchError';
  }
}

export class InvalidWebhookSignatureError extends Error {
  constructor() {
    super('Webhook signature verification failed');
    this.name = 'InvalidWebhookSignatureError';
  }
}
