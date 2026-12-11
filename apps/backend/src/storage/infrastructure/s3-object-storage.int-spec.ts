import { Readable } from 'node:stream';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ObjectKey } from '../domain/object-key.js';
import { S3ObjectStorage } from './s3-object-storage.js';

/** Same image as in docker-compose.development.yaml. */
const RUSTFS_IMAGE =
  'rustfs/rustfs@sha256:69bd3c4d8d79b74723bfd68c9fbd9085155d4d4b44a5a136d87502f3075cc68c';
const USER = 'takt';
const PASSWORD = 'takt-secret';

async function readAll(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks);
}

describe('S3ObjectStorage', () => {
  let container: StartedTestContainer;
  let storage: S3ObjectStorage;

  beforeAll(async () => {
    container = await new GenericContainer(RUSTFS_IMAGE)
      .withEnvironment({
        RUSTFS_ACCESS_KEY: USER,
        RUSTFS_SECRET_KEY: PASSWORD,
      })
      .withExposedPorts(9000)
      .withWaitStrategy(Wait.forHttp('/health', 9000))
      .start();
    storage = new S3ObjectStorage(
      {
        s3Endpoint: `http://${container.getHost()}:${container.getMappedPort(9000)}`,
        s3Region: 'us-east-1',
        s3AccessKeyId: USER,
        s3SecretAccessKey: PASSWORD,
        s3Bucket: 'takt-test',
      },
      { attempts: 30, delayMs: 500 },
    );
    await storage.onApplicationBootstrap();
  });

  afterAll(async () => {
    storage?.onApplicationShutdown();
    await container?.stop();
  });

  it('reads back the bytes, content type and size of a stored object', async () => {
    const key = ObjectKey.of('avatars/put-get.webp');
    const body = Buffer.from('webp-bytes');

    await storage.put(key, body, 'image/webp');
    const object = await storage.get(key);

    expect(object?.contentType).toBe('image/webp');
    expect(object?.size).toBe(body.length);
    expect(await readAll(object!.body)).toEqual(body);
  });

  it('replaces the object stored under the same key', async () => {
    const key = ObjectKey.of('avatars/replace.webp');

    await storage.put(key, Buffer.from('first'), 'image/webp');
    await storage.put(key, Buffer.from('second'), 'image/webp');

    expect(await readAll((await storage.get(key))!.body)).toEqual(Buffer.from('second'));
  });

  it('returns null for an unknown key', async () => {
    expect(await storage.get(ObjectKey.of('avatars/unknown.webp'))).toBeNull();
  });

  it('removes an object and does not fail for an unknown key', async () => {
    const key = ObjectKey.of('avatars/delete.webp');
    await storage.put(key, Buffer.from('x'), 'image/webp');

    await storage.delete(key);
    await storage.delete(key);

    expect(await storage.get(key)).toBeNull();
  });
});
