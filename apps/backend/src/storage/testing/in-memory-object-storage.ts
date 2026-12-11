import { Readable } from 'node:stream';
import { ObjectStorage } from '../application/ports/object-storage.js';
import type { ObjectKey } from '../domain/object-key.js';
import { StoredObject } from '../domain/stored-object.js';

/** Fake of `ObjectStorage` for tests. It keeps the objects in memory. */
export class InMemoryObjectStorage extends ObjectStorage {
  private readonly objects = new Map<string, { body: Buffer; contentType: string }>();

  override put(key: ObjectKey, body: Buffer, contentType: string): Promise<void> {
    this.objects.set(key.value, { body: Buffer.from(body), contentType });
    return Promise.resolve();
  }

  override get(key: ObjectKey): Promise<StoredObject | null> {
    const object = this.objects.get(key.value);
    if (object === undefined) {
      return Promise.resolve(null);
    }
    return Promise.resolve(
      new StoredObject(key, object.contentType, object.body.length, Readable.from([object.body])),
    );
  }

  override delete(key: ObjectKey): Promise<void> {
    this.objects.delete(key.value);
    return Promise.resolve();
  }

  /** Keys of all stored objects, for assertions in tests. */
  keys(): string[] {
    return [...this.objects.keys()];
  }
}
