import { describe, expect, it } from 'vitest';
import { RetroCardText } from './retro-card-text.js';
import { RetroColumns } from './retro-columns.js';
import { RetroCardLimitReachedError } from './retro.errors.js';
import { Retro } from './retro.js';

const aRetro = (cardCount = 0) =>
  Retro.restore({ id: 'retro-1', organizationId: 'org-1', sprintId: 'sprint-1', cardCount });

const aNewCard = () => ({
  id: 'card-1',
  column: RetroColumns.TryNext,
  text: RetroCardText.create('Кэш сборки'),
  authorId: 'vera',
});

describe('Retro', () => {
  it('puts a new card into its own retro and counts it', () => {
    const retro = aRetro();

    const card = retro.addCard(aNewCard());

    expect(card).toMatchObject({ id: 'card-1', retroId: 'retro-1', organizationId: 'org-1' });
    expect(retro.cardCount).toBe(1);
  });

  it('takes the two hundredth card', () => {
    const retro = aRetro(199);

    retro.addCard(aNewCard());

    expect(retro.cardCount).toBe(200);
  });

  it('refuses the two hundred and first card', () => {
    const retro = aRetro(200);

    expect(() => retro.addCard(aNewCard())).toThrow(RetroCardLimitReachedError);
    expect(retro.cardCount).toBe(200);
  });
});
