import type { Readable } from 'node:stream';
import type { ObjectKey } from './object-key.js';

/** An object read from the storage. `body` is a stream that the caller must consume. */
export class StoredObject {
  constructor(
    readonly key: ObjectKey,
    readonly contentType: string,
    readonly size: number,
    readonly body: Readable,
  ) {}
}
