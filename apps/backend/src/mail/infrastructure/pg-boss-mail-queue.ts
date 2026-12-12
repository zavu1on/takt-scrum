import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PgBoss } from 'pg-boss';
import { AppConfig } from '../../config/app-config.service.js';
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
export class PgBossMailQueue
  extends MailQueue
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PgBossMailQueue.name);
  private readonly boss: PgBoss;
  private readonly options: Required<MailQueueOptions>;

  constructor(
    config: AppConfig,
    private readonly deliverMail: DeliverMailUseCase,
    @Inject(MAIL_QUEUE_OPTIONS) options: MailQueueOptions,
  ) {
    super();
    this.options = { ...DEFAULT_MAIL_QUEUE_OPTIONS, ...options };
    // Every worker holds a connection while it fetches or deletes a job, so the pool
    // must be larger than the worker count.
    this.boss = new PgBoss({
      connectionString: config.databaseUrl,
      max: this.options.workerConcurrency + 2,
    });
    this.boss.on('error', (error) => {
      this.logger.error(`pg-boss error: ${error.message}`);
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.boss.start();
    await this.boss.createQueue(QUEUE_NAME, {
      retryLimit: this.options.retryLimit,
      retryDelay: this.options.retryDelaySeconds,
      retryBackoff: this.options.retryBackoff,
      // Only failed jobs stay here: a delivered job is deleted by the worker at once.
      deleteAfterSeconds: this.options.failedRetentionSeconds,
    });
    await this.boss.work(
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

  async onApplicationShutdown(): Promise<void> {
    await this.boss.stop({ graceful: true });
  }

  async enqueue(message: MailMessage): Promise<void> {
    await this.boss.send(QUEUE_NAME, message.toPayload());
  }

  private async handle(jobId: string, data: unknown, retryCount: number): Promise<void> {
    let message: MailMessage;
    try {
      message = MailMessage.fromPayload(data);
    } catch (error) {
      if (!(error instanceof InvalidMailMessageError)) throw error;
      // Retrying cannot fix a broken payload, so the job is dropped.
      this.logger.error(`Mail job ${jobId} has an invalid payload and is dropped`);
      await this.boss.deleteJob(QUEUE_NAME, jobId);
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
    await this.boss.deleteJob(QUEUE_NAME, jobId);
  }
}
