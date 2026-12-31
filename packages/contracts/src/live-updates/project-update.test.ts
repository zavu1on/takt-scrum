import { describe, expect, it } from 'vitest';

import { projectUpdateSchema } from '../index.js';

describe('projectUpdateSchema', () => {
  it.each(['board', 'retro'])('accepts a message about the %s', (kind) => {
    expect(projectUpdateSchema.safeParse({ kind }).data).toEqual({ kind });
  });

  it.each([{ kind: 'comments' }, { kind: '' }, {}, null, 'board'])(
    'rejects %j, so the client can skip it',
    (message) => {
      expect(projectUpdateSchema.safeParse(message).success).toBe(false);
    },
  );
});
