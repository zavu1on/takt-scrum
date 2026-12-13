import { type DynamicModule, Module } from '@nestjs/common';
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
  static register(options: MailModuleOptions = {}): DynamicModule {
    return {
      module: MailModule,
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
