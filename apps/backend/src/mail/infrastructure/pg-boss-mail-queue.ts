import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { PgBossConnection } from '../../jobs/pg-boss-connection.js';
import { MailQueue } from '../application/ports/mail-queue.js';
import { DeliverMailUseCase } from '../application/use-cases/deliver-mail.use-case.js';
import { InvalidMailMessageError, MailMessage } from '../domain/mail-message.js';
import {
  DEFAULT_MAIL_QUEUE_OPTIONS,
  MAIL_QUEUE_OPTIONS,
  type MailQueueOptions,
} from './mail-queue-options.js';

const QUEUE_NAME = 'mail';

/**
 * `MailQueue` on pg-boss. The same class runs the worker, so replacing this adapter
 * removes pg-boss completely. pg-boss keeps its tables in its own `pgboss` schema.
 */
@Injectable()
export class PgBossMailQueue extends MailQueue implements OnApplicationBootstrap {
  private readonly logger = new Logger(PgBossMailQueue.name);
  private readonly options: Required<MailQueueOptions>;

  constructor(
    private readonly connection: PgBossConnection,
    private readonly deliverMail: DeliverMailUseCase,
    @Inject(MAIL_QUEUE_OPTIONS) options: MailQueueOptions,
  ) {
    super();
    this.options = { ...DEFAULT_MAIL_QUEUE_OPTIONS, ...options };
  }

  async onApplicationBootstrap(): Promise<void> {
    const boss = await this.connection.started();
    await boss.createQueue(QUEUE_NAME, {
      retryLimit: this.options.retryLimit,
      retryDelay: this.options.retryDelaySeconds,
      retryBackoff: this.options.retryBackoff,
      // Only failed jobs stay here: a delivered job is deleted by the worker at once.
      deleteAfterSeconds: this.options.failedRetentionSeconds,
    });
    await boss.work(
      QUEUE_NAME,
      {
        pollingIntervalSeconds: this.options.pollingIntervalSeconds,
        localConcurrency: this.options.workerConcurrency,
      },
      async ([job]) => {
        if (job === undefined) return;
        await this.handle(job.id, job.data, job.retryCount);
      },
    );
  }

  async enqueue(message: MailMessage): Promise<void> {
    const boss = await this.connection.started();
    await boss.send(QUEUE_NAME, message.toPayload());
  }

  private async handle(jobId: string, data: unknown, retryCount: number): Promise<void> {
    const boss = await this.connection.started();
    let message: MailMessage;
    try {
      message = MailMessage.fromPayload(data);
    } catch (error) {
      if (!(error instanceof InvalidMailMessageError)) throw error;
      // Retrying cannot fix a broken payload, so the job is dropped.
      this.logger.error(`Mail job ${jobId} has an invalid payload and is dropped`);
      await boss.deleteJob(QUEUE_NAME, jobId);
      return;
    }
    try {
      await this.deliverMail.execute(message);
    } catch (error) {
      // The log has the mail type and job id only: the address and the link are private.
      const attempt = retryCount + 1;
      this.logger.error(
        `Mail delivery failed: type=${message.type} jobId=${jobId} attempt=${attempt}/${this.options.retryLimit + 1}`,
      );
      throw error;
    }
    await boss.deleteJob(QUEUE_NAME, jobId);
  }
}
