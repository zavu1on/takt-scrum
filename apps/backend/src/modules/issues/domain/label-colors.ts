// Same palette as LABEL_COLORS in @takt/contracts: the domain must not import contracts.
const PALETTE = ['violet', 'green', 'blue', 'amber', 'red', 'teal', 'pink', 'slate'] as const;

export type LabelColorName = (typeof PALETTE)[number];

/** A color of a label from the fixed palette, handed out in a circle. */
export class LabelColor {
  private constructor(readonly value: LabelColorName) {}

  /** @param ordinal the number of labels the project already has */
  static forOrdinal(ordinal: number): LabelColor {
    return new LabelColor(PALETTE[ordinal % PALETTE.length]!);
  }

  /** Rebuilds a stored color without checks. */
  static restore(value: string): LabelColor {
    return new LabelColor(value as LabelColorName);
  }
}
