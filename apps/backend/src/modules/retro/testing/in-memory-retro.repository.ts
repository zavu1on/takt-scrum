import { RetroRepository, type RetroToOpen } from '../application/ports/retro.repository.js';
import type { RetroCard } from '../domain/retro-card.js';
import { Retro } from '../domain/retro.js';

/** Fake of the retro repository. It keeps the cards in the order of the creation. */
export class InMemoryRetroRepository extends RetroRepository {
  private readonly retros: RetroToOpen[] = [];
  private readonly cards: RetroCard[] = [];

  openForUpdate(candidate: RetroToOpen): Promise<Retro> {
    let retro = this.retros.find((stored) => stored.sprintId === candidate.sprintId);
    if (retro === undefined) {
      retro = candidate;
      this.retros.push(candidate);
    }
    const { id } = retro;
    return Promise.resolve(
      Retro.restore({
        ...retro,
        cardCount: this.cards.filter((card) => card.retroId === id).length,
      }),
    );
  }

  addCard(card: RetroCard): Promise<void> {
    this.cards.push(card);
    return Promise.resolve();
  }

  listCards(organizationId: string, sprintId: string): Promise<RetroCard[]> {
    const retro = this.retros.find(
      (stored) => stored.organizationId === organizationId && stored.sprintId === sprintId,
    );
    return Promise.resolve(this.cards.filter((card) => card.retroId === retro?.id).reverse());
  }

  async findCardForUpdate(
    organizationId: string,
    sprintId: string,
    cardId: string,
  ): Promise<RetroCard | null> {
    const cards = await this.listCards(organizationId, sprintId);
    return cards.find((card) => card.id === cardId) ?? null;
  }

  // The fake hands out the stored objects, so a change is already in place.
  saveText(_card: RetroCard): Promise<void> {
    return Promise.resolve();
  }

  deleteCard(cardId: string): Promise<void> {
    this.cards.splice(
      this.cards.findIndex((card) => card.id === cardId),
      1,
    );
    return Promise.resolve();
  }
}
