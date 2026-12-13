/** Base class of all domain errors. It knows nothing about HTTP: the presentation layer maps it. */
export abstract class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}
