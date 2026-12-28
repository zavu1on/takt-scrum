import { z } from 'zod';
import { commentAuthorSchema } from '../issues/comments.js';

export const RETRO_COLUMNS = ['went_well', 'went_wrong', 'try_next'] as const;
export const retroColumnSchema = z.enum(RETRO_COLUMNS);
export type RetroColumn = z.infer<typeof retroColumnSchema>;

export const RETRO_CARD_TEXT_MAX = 500;
/** The most cards one retro may hold. */
export const RETRO_CARDS_MAX = 200;
export const retroCardTextSchema = z
  .string()
  // PostgreSQL cannot store this character and would answer with a server error.
  .refine((text) => !text.includes('\u0000'), { message: 'The text must not contain NUL' })
  .trim()
  .min(1)
  .max(RETRO_CARD_TEXT_MAX);

export const retroCardSchema = z.object({
  id: z.uuid(),
  column: retroColumnSchema,
  text: z.string(),
  /** Null when the account of the author is deleted. */
  author: commentAuthorSchema.nullable(),
  /** The server decides what the current user may do with the card. */
  canEdit: z.boolean(),
  canDelete: z.boolean(),
});
export type RetroCard = z.infer<typeof retroCardSchema>;

export const retroResponseSchema = z.object({
  sprint: z.object({ number: z.int().positive(), name: z.string() }),
  /** Newest first. */
  cards: z.array(retroCardSchema),
});
export type RetroResponse = z.infer<typeof retroResponseSchema>;

export const createRetroCardRequestSchema = z.strictObject({
  column: retroColumnSchema,
  text: retroCardTextSchema,
});
export type CreateRetroCardRequest = z.infer<typeof createRetroCardRequestSchema>;

export const updateRetroCardRequestSchema = z.strictObject({ text: retroCardTextSchema });
export type UpdateRetroCardRequest = z.infer<typeof updateRetroCardRequestSchema>;

export const RETRO_ERROR_CODES = [
  'RETRO_CARD_NOT_FOUND',
  'RETRO_CARD_NOT_AUTHOR',
  'RETRO_CARD_LIMIT_REACHED',
] as const;
export const retroErrorCodeSchema = z.enum(RETRO_ERROR_CODES);
export type RetroErrorCode = z.infer<typeof retroErrorCodeSchema>;
