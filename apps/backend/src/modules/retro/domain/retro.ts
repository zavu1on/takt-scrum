import { RetroCard } from './retro-card.js';
import type { RetroCardText } from './retro-card-text.js';
import type { RetroColumns } from './retro-columns.js';
import { RetroCardLimitReachedError } from './retro.errors.js';

export interface NewRetroCard {
  id: string;
  column: RetroColumns;
  text: RetroCardText;
  authorId: string;
}

/** The retro of one completed sprint. */
export class Retro {
  // Repeated in the contracts, because the domain does not depend on them.
  static readonly MAX_CARDS = 200;

  private constructor(
    readonly id: string,
    readonly organizationId: string,
    readonly sprintId: string,
    private cards: number,
  ) {}

  static restore(state: {
    id: string;
    organizationId: string;
    sprintId: string;
    cardCount: number;
  }): Retro {
    return new Retro(state.id, state.organizationId, state.sprintId, state.cardCount);
  }

  get cardCount(): number {
    return this.cards;
  }

  /** @throws RetroCardLimitReachedError when the retro is full */
  addCard(card: NewRetroCard): RetroCard {
    if (this.cards >= Retro.MAX_CARDS) {
      throw new RetroCardLimitReachedError(`A retro holds at most ${Retro.MAX_CARDS} cards`);
    }
    this.cards += 1;
    return RetroCard.restore({ ...card, organizationId: this.organizationId, retroId: this.id });
  }
}
