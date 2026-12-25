import { type DynamicModule, Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module.js';
import { MailQueue } from './application/ports/mail-queue.js';
import { MailTransport } from './application/ports/mail-transport.js';
import { DeliverMailUseCase } from './application/use-cases/deliver-mail.use-case.js';
import { MAIL_QUEUE_OPTIONS, type MailQueueOptions } from './infrastructure/mail-queue-options.js';
import { NodemailerMailTransport } from './infrastructure/nodemailer-mail-transport.js';
import { PgBossMailQueue } from './infrastructure/pg-boss-mail-queue.js';

export interface MailModuleOptions {
  readonly queueOptions?: MailQueueOptions;
}

/** Binds the mail ports to their adapters and exports the `MailQueue` port. */
@Module({})
export class MailModule {
  // Nest tells dynamic modules apart by object reference. A new object for every consumer would
  // start a second set of mail workers on the shared pg-boss pool.
  private static readonly shared: DynamicModule = MailModule.create({});

  /** @returns one shared module when called without options, else a separate module */
  static register(options?: MailModuleOptions): DynamicModule {
    return options === undefined ? MailModule.shared : MailModule.create(options);
  }

  private static create(options: MailModuleOptions): DynamicModule {
    return {
      module: MailModule,
      imports: [JobsModule],
      providers: [
        { provide: MAIL_QUEUE_OPTIONS, useValue: options.queueOptions ?? {} },
        { provide: MailTransport, useClass: NodemailerMailTransport },
        { provide: MailQueue, useClass: PgBossMailQueue },
        DeliverMailUseCase,
      ],
      exports: [MailQueue],
    };
  }
}
