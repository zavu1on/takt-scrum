import type { RetroCard } from '../../domain/retro-card.js';
import { RetroCardNotFoundError } from '../../domain/retro.errors.js';
import type { RetroRepository } from '../ports/retro.repository.js';

/**
 * Locks a card for its change, so an edit and a removal of one card take turns.
 * @throws RetroCardNotFoundError when the retro of the sprint has no such card
 */
export async function lockCard(
  retros: RetroRepository,
  organizationId: string,
  sprintId: string,
  cardId: string,
): Promise<RetroCard> {
  const card = await retros.findCardForUpdate(organizationId, sprintId, cardId);
  if (card === null) throw new RetroCardNotFoundError('Card not found');
  return card;
}
