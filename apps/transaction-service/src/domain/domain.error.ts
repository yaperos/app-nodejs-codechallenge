/** Base class for business rule violations. The API layer maps them to client errors. */
export abstract class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}
