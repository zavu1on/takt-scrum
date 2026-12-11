import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  Inject,
  Injectable,
  Logger,
  Optional,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { AppConfig } from '../../config/app-config.service.js';
import { ObjectStorage } from '../application/ports/object-storage.js';
import type { ObjectKey } from '../domain/object-key.js';
import { StoredObject } from '../domain/stored-object.js';

export type S3Settings = Pick<
  AppConfig,
  's3Endpoint' | 's3Region' | 's3AccessKeyId' | 's3SecretAccessKey' | 's3Bucket'
>;

export interface S3RetryOptions {
  readonly attempts: number;
  readonly delayMs: number;
}

/** Optional DI token to override the bucket creation retries, for tests. */
export const S3_RETRY_OPTIONS = Symbol('S3_RETRY_OPTIONS');

const DEFAULT_RETRY: S3RetryOptions = { attempts: 10, delayMs: 1000 };

/**
 * `ObjectStorage` on the S3 API. It works with RustFS and other S3-compatible servers,
 * so `forcePathStyle` is on. The bucket is created on start, because the server may
 * still be booting, the creation is retried.
 */
@Injectable()
export class S3ObjectStorage
  extends ObjectStorage
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(S3ObjectStorage.name);
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(
    @Inject(AppConfig) settings: S3Settings,
    @Optional() @Inject(S3_RETRY_OPTIONS) private readonly retry: S3RetryOptions = DEFAULT_RETRY,
  ) {
    super();
    this.bucket = settings.s3Bucket;
    this.client = new S3Client({
      endpoint: settings.s3Endpoint,
      region: settings.s3Region,
      credentials: {
        accessKeyId: settings.s3AccessKeyId,
        secretAccessKey: settings.s3SecretAccessKey,
      },
      forcePathStyle: true,
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.ensureBucket();
  }

  onApplicationShutdown(): void {
    this.client.destroy();
  }

  /** Creates the bucket when it is missing. Retries while the server is not reachable yet. */
  async ensureBucket(): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        try {
          await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
        } catch (error) {
          if (
            (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 404
          ) {
            throw error;
          }
          await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
        }
        return;
      } catch (error) {
        if (attempt >= this.retry.attempts) throw error;
        this.logger.warn(`Bucket check failed (attempt ${attempt}), retrying`);
        await sleep(this.retry.delayMs);
      }
    }
  }

  override async put(key: ObjectKey, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key.value,
        Body: body,
        ContentType: contentType,
        ContentLength: body.length,
      }),
    );
  }

  override async get(key: ObjectKey): Promise<StoredObject | null> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key.value }),
      );
      if (response.Body === undefined) return null;
      return new StoredObject(
        key,
        response.ContentType ?? 'application/octet-stream',
        response.ContentLength ?? 0,
        response.Body as Readable,
      );
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  override async delete(key: ObjectKey): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key.value }));
  }
}
