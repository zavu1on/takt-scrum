import { z } from 'zod';
import { storableTextSchema } from '../common/storable-text.js';

export const LABEL_COLORS = [
  'violet',
  'green',
  'blue',
  'amber',
  'red',
  'teal',
  'pink',
  'slate',
] as const;
export const labelColorSchema = z.enum(LABEL_COLORS);
export type LabelColor = z.infer<typeof labelColorSchema>;

export const LABEL_NAME_MAX = 30;

export const labelSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  color: labelColorSchema,
});
export type Label = z.infer<typeof labelSchema>;

/** The color is not sent: the server picks it from the palette. */
export const createLabelRequestSchema = z.strictObject({
  name: storableTextSchema.trim().min(1).max(LABEL_NAME_MAX),
});
export type CreateLabelRequest = z.infer<typeof createLabelRequestSchema>;

export const labelsResponseSchema = z.array(labelSchema);
export type LabelsResponse = z.infer<typeof labelsResponseSchema>;
