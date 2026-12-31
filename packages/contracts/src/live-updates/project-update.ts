import { z } from 'zod';

export const PROJECT_UPDATE_KINDS = ['board', 'retro'] as const;
export const projectUpdateKindSchema = z.enum(PROJECT_UPDATE_KINDS);
export type ProjectUpdateKind = z.infer<typeof projectUpdateKindSchema>;

/**
 * A message of the project update stream. It names only what changed, so the client reads the data
 * again through the usual routes. A client skips a message that does not match, for example a new kind.
 */
export const projectUpdateSchema = z.object({ kind: projectUpdateKindSchema });
export type ProjectUpdate = z.infer<typeof projectUpdateSchema>;
