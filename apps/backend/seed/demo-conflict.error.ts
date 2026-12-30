/** A row that the seed did not create holds the address or an email of the demo. */
export class DemoConflictError extends Error {
  override readonly name = 'DemoConflictError';
}
