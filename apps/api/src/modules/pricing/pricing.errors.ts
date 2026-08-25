export class EditionNotBookableError extends Error {
  constructor(readonly editionId: string, reason: string) {
    super(`Edition ${editionId} cannot be booked: ${reason}`);
    this.name = 'EditionNotBookableError';
  }
}
