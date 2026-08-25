export class InvalidCredentialsError extends Error {
  constructor() {
    // One message for "no such user" and "wrong password" alike — a different
    // message for each turns the login endpoint into a user enumeration oracle.
    super('Invalid email or password');
    this.name = 'InvalidCredentialsError';
  }
}

export class InvalidRefreshTokenError extends Error {
  constructor(message = 'Refresh token is invalid, expired or already used') {
    super(message);
    this.name = 'InvalidRefreshTokenError';
  }
}

export class AccountDisabledError extends Error {
  constructor() {
    super('Account is disabled');
    this.name = 'AccountDisabledError';
  }
}
