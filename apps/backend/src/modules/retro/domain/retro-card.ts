import type { RetroActor } from './retro-actor.js';
import type { RetroCardText } from './retro-card-text.js';
import type { RetroColumns } from './retro-columns.js';
import { RetroCardNotAuthorError } from './retro.errors.js';

export interface RetroCardState {
  id: string;
  organizationId: string;
  retroId: string;
  column: RetroColumns;
  text: RetroCardText;
  authorId: string;
}

/** What a user may do with a card. */
export interface RetroCardActions {
  canEdit: boolean;
  canDelete: boolean;
}

/** A card on the retro board. */
export class RetroCard {
  private constructor(private readonly state: RetroCardState) {}

  /** Restores a card. A new card is made by `Retro.addCard`. */
  static restore(state: RetroCardState): RetroCard {
    return new RetroCard(state);
  }

  get id(): string {
    return this.state.id;
  }

  get organizationId(): string {
    return this.state.organizationId;
  }

  get retroId(): string {
    return this.state.retroId;
  }

  get column(): RetroColumns {
    return this.state.column;
  }

  get text(): RetroCardText {
    return this.state.text;
  }

  get authorId(): string {
    return this.state.authorId;
  }

  actionsFor(actor: RetroActor): RetroCardActions {
    return { canEdit: this.isEditableBy(actor), canDelete: this.isDeletableBy(actor) };
  }

  /** @throws RetroCardNotAuthorError when the actor may not edit the card */
  edit(actor: RetroActor, text: RetroCardText): void {
    if (!this.isEditableBy(actor)) {
      throw new RetroCardNotAuthorError('Only the author may edit the card');
    }
    this.state.text = text;
  }

  /** @throws RetroCardNotAuthorError when the actor may not delete the card */
  assertDeletableBy(actor: RetroActor): void {
    if (!this.isDeletableBy(actor)) {
      throw new RetroCardNotAuthorError('Only the author or a Lead may delete the card');
    }
  }

  private isEditableBy(actor: RetroActor): boolean {
    return actor.canJoinRetro && actor.userId === this.authorId;
  }

  private isDeletableBy(actor: RetroActor): boolean {
    return actor.canJoinRetro && (actor.userId === this.authorId || actor.isLead);
  }
}
