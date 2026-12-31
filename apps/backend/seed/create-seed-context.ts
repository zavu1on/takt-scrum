import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { APP_OPTIONS } from '../src/app-options.js';
import { AppModule } from '../src/app.module.js';
import { JobScheduler } from '../src/jobs/job-scheduler.js';
import { ManualJobScheduler } from '../src/jobs/testing/manual-job-scheduler.js';
import { MailQueue } from '../src/mail/application/ports/mail-queue.js';
import { RecordingMailQueue } from '../src/mail/testing/recording-mail-queue.js';
import { PulseRecalculationQueue } from '../src/modules/pulse/application/ports/pulse-recalculation-queue.js';
import { RecordingPulseRecalculationQueue } from '../src/modules/pulse/testing/recording-pulse-recalculation-queue.js';
import { ObjectStorage } from '../src/storage/application/ports/object-storage.js';
import { InMemoryObjectStorage } from '../src/storage/testing/in-memory-object-storage.js';

/**
 * The application without background work: nothing reads or fills the queues of pg-boss, and
 * Mailpit and the object storage are not needed. `@nestjs/testing` is a dev dependency, which is
 * fine for a command that works only in development.
 *
 * @returns the application before `init()`, so nothing is connected to the database yet
 */
export async function createSeedContext(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MailQueue)
    .useValue(new RecordingMailQueue())
    .overrideProvider(PulseRecalculationQueue)
    .useValue(new RecordingPulseRecalculationQueue())
    .overrideProvider(JobScheduler)
    .useValue(new ManualJobScheduler())
    .overrideProvider(ObjectStorage)
    .useValue(new InMemoryObjectStorage())
    .compile();
  return moduleRef.createNestApplication({
    ...APP_OPTIONS,
    bufferLogs: false,
    logger: ['warn', 'error'],
  });
}
