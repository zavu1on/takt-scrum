import { v7 } from 'uuid';

/** Creates a UUID v7. Ids are generated in code, never by the database. */
export function newId(): string {
  return v7();
}
