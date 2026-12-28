import type { RetroCard } from '../../domain/retro-card.js';
import type { Retro } from '../../domain/retro.js';

export interface RetroToOpen {
  /** Used only when the sprint has no retro yet. */
  id: string;
  organizationId: string;
  sprintId: string;
}

/** Stores retros and their cards. */
export abstract class RetroRepository {
  /**
   * Gives the retro of the sprint and creates it first when there is none. It locks the retro until
   * the end of the transaction, so the card count stays true. Call it inside `UnitOfWork.run`.
   */
  abstract openForUpdate(retro: RetroToOpen): Promise<Retro>;

  abstract addCard(card: RetroCard): Promise<void>;

  /** @returns the cards of the retro of the sprint, the newest first; empty when it has no retro */
  abstract listCards(organizationId: string, sprintId: string): Promise<RetroCard[]>;

  /**
   * Locks the card until the end of the transaction. Call it inside `UnitOfWork.run`.
   * @returns the card of the retro of the sprint, or null when that retro of the organization has
   * no card with the id, which may be any text
   */
  abstract findCardForUpdate(
    organizationId: string,
    sprintId: string,
    cardId: string,
  ): Promise<RetroCard | null>;

  abstract saveText(card: RetroCard): Promise<void>;

  abstract deleteCard(cardId: string): Promise<void>;
}
