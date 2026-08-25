export class NoApprovalTierError extends Error {
  constructor(type: string, value: string) {
    super(`No approval tier configured for ${type} at value ${value}`);
    this.name = 'NoApprovalTierError';
  }
}

export class SelfApprovalBeyondLimitError extends Error {
  constructor(readonly requiredRole: string) {
    super(`This request requires ${requiredRole} approval; you cannot approve it yourself`);
    this.name = 'SelfApprovalBeyondLimitError';
  }
}

export class ApprovalAlreadyDecidedError extends Error {
  constructor() {
    super('This approval request has already been decided');
    this.name = 'ApprovalAlreadyDecidedError';
  }
}
