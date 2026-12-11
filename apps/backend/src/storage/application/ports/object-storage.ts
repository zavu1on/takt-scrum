import type { ObjectKey } from '../../domain/object-key.js';
import type { StoredObject } from '../../domain/stored-object.js';

/**
 * Object storage for files. It stores bytes and does not know their owners:
 * the consumer checks access rights before it calls the port.
 */
export abstract class ObjectStorage {
  /** Stores the bytes under the key and replaces an existing object. */
  abstract put(key: ObjectKey, body: Buffer, contentType: string): Promise<void>;

  /** @returns the object, or `null` when the key is unknown. */
  abstract get(key: ObjectKey): Promise<StoredObject | null>;

  /** Removes the object. An unknown key is not an error. */
  abstract delete(key: ObjectKey): Promise<void>;
}
