/** DI token for `MailQueueOptions`. */
export const MAIL_QUEUE_OPTIONS = Symbol('MAIL_QUEUE_OPTIONS');

/** Tuning of the mail queue. Tests shorten the delays, production uses the defaults. */
export interface MailQueueOptions {
  /** Number of retries after the first attempt. Default 4, so a mail gets 5 attempts. */
  readonly retryLimit?: number;
  /** Base delay before a retry, in seconds. It grows exponentially. Default 30. */
  readonly retryDelaySeconds?: number;
  /** Whether the retry delay grows exponentially. Default true. Tests turn it off for fixed delays. */
  readonly retryBackoff?: boolean;
  /** How long a failed job stays in the queue, in seconds. Default 7 days. */
  readonly failedRetentionSeconds?: number;
  /** How often the worker checks for new jobs, in seconds. Minimum 0.5. Default 2. */
  readonly pollingIntervalSeconds?: number;
}

export const DEFAULT_MAIL_QUEUE_OPTIONS = {
  retryLimit: 4,
  retryDelaySeconds: 30,
  retryBackoff: true,
  failedRetentionSeconds: 7 * 24 * 60 * 60,
  pollingIntervalSeconds: 2,
} as const satisfies Required<MailQueueOptions>;
