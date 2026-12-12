import { Module } from '@nestjs/common';
import { ImageProcessor } from './application/ports/image-processor.js';
import { ObjectStorage } from './application/ports/object-storage.js';
import { S3ObjectStorage } from './infrastructure/s3-object-storage.js';
import { SharpImageProcessor } from './infrastructure/sharp-image-processor.js';

/** Binds the `ObjectStorage` and `ImageProcessor` ports to their adapters and exports the ports. */
@Module({
  providers: [
    { provide: ObjectStorage, useClass: S3ObjectStorage },
    { provide: ImageProcessor, useClass: SharpImageProcessor },
  ],
  exports: [ObjectStorage, ImageProcessor],
})
export class StorageModule {}
