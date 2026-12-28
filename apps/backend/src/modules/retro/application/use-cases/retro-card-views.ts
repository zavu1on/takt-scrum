import { Injectable } from '@nestjs/common';
import type { RetroActor } from '../../domain/retro-actor.js';
import type { RetroCard, RetroCardActions } from '../../domain/retro-card.js';
import type { RetroColumns } from '../../domain/retro-columns.js';
import { type RetroAuthor, RetroAuthors } from '../ports/retro-authors.js';

/** A card as one user sees it. */
export interface RetroCardView extends RetroCardActions {
  id: string;
  column: RetroColumns;
  text: string;
  /** `null` when the author deleted the account. */
  author: (RetroAuthor & { formerMember: boolean }) | null;
}

/** Adds the authors and the allowed actions to cards. The board and the card answers share it. */
@Injectable()
export class RetroCardViews {
  constructor(private readonly authors: RetroAuthors) {}

  async build(
    organizationId: string,
    cards: readonly RetroCard[],
    actor: RetroActor,
  ): Promise<RetroCardView[]> {
    const authorIds = [...new Set(cards.map((card) => card.authorId))];
    if (authorIds.length === 0) return [];
    const [found, active] = await Promise.all([
      this.authors.findByIds(authorIds),
      this.authors.activeMembersAmong(organizationId, authorIds),
    ]);
    const activeIds = new Set(active);
    const byId = new Map(found.map((author) => [author.userId, author]));
    return cards.map((card) => {
      const author = byId.get(card.authorId);
      return {
        id: card.id,
        column: card.column,
        text: card.text.value,
        author:
          author === undefined ? null : { ...author, formerMember: !activeIds.has(author.userId) },
        ...card.actionsFor(actor),
      };
    });
  }
}
