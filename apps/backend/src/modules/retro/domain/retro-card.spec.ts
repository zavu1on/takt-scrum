import { describe, expect, it } from 'vitest';
import { RetroActor } from './retro-actor.js';
import { RetroCardText } from './retro-card-text.js';
import { RetroCard } from './retro-card.js';
import { RetroColumns } from './retro-columns.js';
import { RetroCardNotAuthorError } from './retro.errors.js';

const aCard = (authorId = 'vera') =>
  RetroCard.restore({
    id: 'card-1',
    organizationId: 'org-1',
    retroId: 'retro-1',
    column: RetroColumns.WentWrong,
    text: RetroCardText.create('Долгие сборки'),
    authorId,
  });

const anActor = (userId: string, { isLead = false, canJoinRetro = true } = {}) =>
  new RetroActor(userId, isLead, canJoinRetro);

describe('RetroCard', () => {
  it('lets its author edit and delete it', () => {
    expect(aCard().actionsFor(anActor('vera'))).toEqual({ canEdit: true, canDelete: true });
  });

  it('lets a Lead delete but not edit a card of someone else', () => {
    expect(aCard().actionsFor(anActor('anna', { isLead: true }))).toEqual({
      canEdit: false,
      canDelete: true,
    });
  });

  it('lets another Member neither edit nor delete it', () => {
    expect(aCard().actionsFor(anActor('dina'))).toEqual({ canEdit: false, canDelete: false });
  });

  it('lets no one without the right to join the retro act on it, not even the author', () => {
    expect(aCard().actionsFor(anActor('vera', { canJoinRetro: false }))).toEqual({
      canEdit: false,
      canDelete: false,
    });
  });

  it('lets its author change the text and keeps the column and the author', () => {
    const card = aCard();

    card.edit(anActor('vera'), RetroCardText.create('Сборка идёт 40 минут'));

    expect(card.text.value).toBe('Сборка идёт 40 минут');
    expect(card.column).toBe(RetroColumns.WentWrong);
    expect(card.authorId).toBe('vera');
  });

  it('does not let a Lead change the text of a card of someone else', () => {
    const card = aCard();

    expect(() =>
      card.edit(anActor('anna', { isLead: true }), RetroCardText.create('Другое')),
    ).toThrow(RetroCardNotAuthorError);
    expect(card.text.value).toBe('Долгие сборки');
  });

  it('lets its author and a Lead delete it', () => {
    expect(() => aCard().assertDeletableBy(anActor('vera'))).not.toThrow();
    expect(() => aCard().assertDeletableBy(anActor('anna', { isLead: true }))).not.toThrow();
  });

  it('does not let another Member delete it', () => {
    expect(() => aCard().assertDeletableBy(anActor('dina'))).toThrow(RetroCardNotAuthorError);
  });
});
