/** Runs several writes as one atomic step. Repositories join the active step on their own. */
export abstract class UnitOfWork {
  /**
   * @param work the writes to run; they commit together when it resolves and roll back together when it throws
   * @returns the result of `work`
   */
  abstract run<T>(work: () => Promise<T>): Promise<T>;

  /**
   * Keeps `work` for after the commit, for effects that must not happen when the action rolls back.
   * Inside `run` the work runs after the outermost transaction is committed, outside its context,
   * and `run` resolves only when it is done. Outside `run` it runs at once.
   * @param key a transaction runs only one work for each key
   * @param work its error is logged with the key and does not change the result of the action
   */
  abstract afterCommit(key: string, work: () => Promise<void>): Promise<void>;
}
