import { describe, expect, it } from 'vitest';
import { RetroCardText } from './retro-card-text.js';
import { InvalidRetroCardTextError } from './retro.errors.js';

describe('RetroCardText', () => {
  it('drops the spaces and line breaks around the text and keeps the ones inside', () => {
    expect(RetroCardText.create(' \n Сборка:\n<b>40 минут</b>  \n').value).toBe(
      'Сборка:\n<b>40 минут</b>',
    );
  });

  it('takes a text of 1 to 500 characters', () => {
    expect(RetroCardText.create('я').value).toBe('я');
    expect(RetroCardText.create(`  ${'я'.repeat(500)}  `).value).toHaveLength(500);
  });

  it('refuses a text of more than 500 characters', () => {
    expect(() => RetroCardText.create('я'.repeat(501))).toThrow(InvalidRetroCardTextError);
  });

  it('refuses a text of only spaces and line breaks', () => {
    expect(() => RetroCardText.create(' \n\n ')).toThrow(InvalidRetroCardTextError);
  });

  it('refuses a text with the NUL character', () => {
    expect(() => RetroCardText.create('Сборка\u0000')).toThrow(InvalidRetroCardTextError);
  });
});
