import { Module } from '@nestjs/common';
import { ObjectStorage } from './application/ports/object-storage.js';
import { S3ObjectStorage } from './infrastructure/s3-object-storage.js';

/** Binds the `ObjectStorage` port to the S3 adapter and exports the port. */
@Module({
  providers: [{ provide: ObjectStorage, useClass: S3ObjectStorage }],
  exports: [ObjectStorage],
})
export class StorageModule {}
