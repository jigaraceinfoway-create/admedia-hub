export class NoCommissionRuleError extends Error {
  constructor(partnerName: string) {
    super(`No active commission rule configured for ${partnerName}`);
    this.name = 'NoCommissionRuleError';
  }
}

export class InvoiceAlreadyIssuedError extends Error {
  constructor() {
    super('An invoice has already been issued for this booking');
    this.name = 'InvoiceAlreadyIssuedError';
  }
}
