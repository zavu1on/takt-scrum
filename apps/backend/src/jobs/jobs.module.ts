import { Module } from '@nestjs/common';
import { JobScheduler } from './job-scheduler.js';
import { PgBossConnection } from './pg-boss-connection.js';
import { PgBossJobScheduler } from './pg-boss-job-scheduler.js';

/** Platform module of background work: the shared pg-boss instance and the daily jobs. */
@Module({
  providers: [PgBossConnection, { provide: JobScheduler, useClass: PgBossJobScheduler }],
  exports: [PgBossConnection, JobScheduler],
})
export class JobsModule {}
