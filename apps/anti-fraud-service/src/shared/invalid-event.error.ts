/** A message that does not follow the event contract. Retrying it will never succeed. */
export class InvalidEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidEventError';
  }
}
