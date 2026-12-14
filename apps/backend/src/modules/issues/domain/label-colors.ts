// Same palette as LABEL_COLORS in @takt/contracts: the domain must not import contracts.
const PALETTE = ['violet', 'green', 'blue', 'amber', 'red', 'teal', 'pink', 'slate'] as const;

export type LabelColor = (typeof PALETTE)[number];

/** Fixed palette of label colors, handed out in a circle. */
export const LabelColors = {
  /** @param ordinal the number of labels the project already has */
  forOrdinal(ordinal: number): LabelColor {
    return PALETTE[ordinal % PALETTE.length]!;
  },
};
