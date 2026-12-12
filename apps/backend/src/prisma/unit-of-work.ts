/** Runs several writes as one atomic step. Repositories join the active step on their own. */
export abstract class UnitOfWork {
  /**
   * @param work the writes to run; they commit together when it resolves and roll back together when it throws
   * @returns the result of `work`
   */
  abstract run<T>(work: () => Promise<T>): Promise<T>;
}
