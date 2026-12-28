import { describe, expect, it } from 'vitest';
import {
  createRetroCardRequestSchema,
  RETRO_CARDS_MAX,
  RETRO_ERROR_CODES,
  retroResponseSchema,
  updateRetroCardRequestSchema,
} from '../index.js';

const sprint = { number: 1, name: 'Спринт 1' };

const card = {
  id: '0b7a4d3e-6f1c-4a58-9d2e-1c5b8f3a7e90',
  column: 'went_wrong',
  text: 'Долгие сборки',
  author: { userId: 'user-vera', name: 'Вера', avatarUrl: null, formerMember: false },
  canEdit: true,
  canDelete: true,
};

const parseCard = (value: object) => retroResponseSchema.safeParse({ sprint, cards: [value] });

describe('retroResponseSchema', () => {
  it('accepts a retro without cards', () => {
    const result = retroResponseSchema.safeParse({ sprint, cards: [] });
    expect(result.success && result.data).toEqual({
      sprint: { number: 1, name: 'Спринт 1' },
      cards: [],
    });
  });

  it('accepts a retro with cards and keeps their order', () => {
    const older = {
      ...card,
      id: '7c1e9f52-3b8a-4d06-a4f1-9e2d6c0b5a13',
      column: 'went_well',
      text: 'Быстрые ревью',
    };
    const result = retroResponseSchema.safeParse({ sprint, cards: [card, older] });
    expect(result.success && result.data.cards).toEqual([card, older]);
  });

  it('accepts a card with an empty author', () => {
    const result = parseCard({ ...card, author: null });
    expect(result.success && result.data.cards[0]?.author).toBeNull();
  });

  it.each(['canEdit', 'canDelete'])('rejects a card without %s', (field) => {
    expect(parseCard({ ...card, [field]: undefined }).success).toBe(false);
  });

  it.each(['ideas', undefined])('rejects a card in column %s', (column) => {
    expect(parseCard({ ...card, column }).success).toBe(false);
  });
});

describe('retroResponseSchema constraints', () => {
  it.each([
    ['an id that is not a UUID', { id: 'card-1' }],
    ['no text', { text: undefined }],
    ['no author field', { author: undefined }],
    ['an author without formerMember', { author: { userId: 'u', name: 'Вера', avatarUrl: null } }],
  ])('rejects a card with %s', (_case, change) => {
    expect(parseCard({ ...card, ...change }).success).toBe(false);
  });

  it.each([
    ['the number 0', { number: 0, name: 'Спринт 1' }],
    ['the number 1.5', { number: 1.5, name: 'Спринт 1' }],
    ['no name', { number: 1 }],
  ])('rejects a sprint with %s', (_case, value) => {
    expect(retroResponseSchema.safeParse({ sprint: value, cards: [] }).success).toBe(false);
  });
});

const createCard = (value: object) =>
  createRetroCardRequestSchema.safeParse({ column: 'went_well', text: 'Долгие сборки', ...value });

describe('createRetroCardRequestSchema', () => {
  it.each(['went_well', 'went_wrong', 'try_next'])('accepts a card for column %s', (column) => {
    expect(createCard({ column }).data).toEqual({ column, text: 'Долгие сборки' });
  });

  it.each(['ideas', undefined])('rejects column %s', (column) => {
    expect(createCard({ column }).success).toBe(false);
  });

  it('accepts a text of 500 characters and rejects 501', () => {
    expect(createCard({ text: 'а'.repeat(500) }).success).toBe(true);
    expect(createCard({ text: 'а'.repeat(501) }).success).toBe(false);
  });

  it('trims the edges and keeps inner line breaks and markup', () => {
    const result = createCard({ text: '  Сборка:\n<b>40 минут</b>  ' });
    expect(result.data?.text).toBe('Сборка:\n<b>40 минут</b>');
  });

  it.each(['', '  \n \n  '])('rejects the empty text %j', (text) => {
    expect(createCard({ text }).success).toBe(false);
  });

  it('rejects a card without text', () => {
    expect(createCard({ text: undefined }).success).toBe(false);
  });

  it('rejects a text with a NUL character', () => {
    expect(createCard({ text: 'Долгие\u0000сборки' }).success).toBe(false);
  });

  it('rejects an unknown field', () => {
    expect(createCard({ author: null }).success).toBe(false);
  });
});

describe('updateRetroCardRequestSchema', () => {
  it('accepts a new text and trims it', () => {
    const result = updateRetroCardRequestSchema.safeParse({ text: '  Долгие сборки\n' });
    expect(result.data).toEqual({ text: 'Долгие сборки' });
  });

  it.each(['', '  \n ', 'а'.repeat(501), 'Долгие\u0000сборки', undefined])(
    'rejects the text %j',
    (text) => {
      expect(updateRetroCardRequestSchema.safeParse({ text }).success).toBe(false);
    },
  );

  it('rejects a change of the column', () => {
    const body = { text: 'Долгие сборки', column: 'try_next' };
    expect(updateRetroCardRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('retro limits and error codes', () => {
  it('allows 200 cards on a board', () => {
    expect(RETRO_CARDS_MAX).toBe(200);
  });

  it('lists the error codes of the retro', () => {
    expect(RETRO_ERROR_CODES).toEqual([
      'RETRO_CARD_NOT_FOUND',
      'RETRO_CARD_NOT_AUTHOR',
      'RETRO_CARD_LIMIT_REACHED',
    ]);
  });
});
