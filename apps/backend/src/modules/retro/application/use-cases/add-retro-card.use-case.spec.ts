import { beforeEach, describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork } from '../../../organizations/testing/immediate-unit-of-work.js';
import { RetroColumns } from '../../domain/retro-columns.js';
import { RetroSprint } from '../../domain/retro-sprint.js';
import {
  RetroSprintNotCompletedError,
  RetroSprintNotFoundError,
} from '../../domain/retro.errors.js';
import { InMemoryRetroAuthors } from '../../testing/in-memory-retro-authors.js';
import { InMemoryRetroSprints } from '../../testing/in-memory-retro-sprints.js';
import { InMemoryRetroRepository } from '../../testing/in-memory-retro.repository.js';
import { RetroChangeHandlers, type RetroChange } from '../retro-change-handlers.js';
import { AddRetroCardUseCase } from './add-retro-card.use-case.js';
import { GetRetroUseCase } from './get-retro.use-case.js';
import { RetroCardViews } from './retro-card-views.js';

const VERA = { userId: 'vera', isLead: false, canJoinRetro: true };

describe('AddRetroCardUseCase', () => {
  let sprints: InMemoryRetroSprints;
  let addCard: AddRetroCardUseCase;
  let getRetro: GetRetroUseCase;
  let changed: RetroChange[];

  beforeEach(() => {
    sprints = new InMemoryRetroSprints();
    const retros = new InMemoryRetroRepository();
    const authors = new InMemoryRetroAuthors();
    authors.add({ userId: 'vera', name: 'Вера', avatarUrl: null });
    const views = new RetroCardViews(authors);
    changed = [];
    const handlers = new RetroChangeHandlers();
    handlers.register(async (change) => {
      changed.push(change);
    });
    addCard = new AddRetroCardUseCase(sprints, retros, views, new ImmediateUnitOfWork(), handlers);
    getRetro = new GetRetroUseCase(sprints, retros, views);
  });

  const addSprint = (number: number, isCompleted = true) =>
    sprints.add(
      'project-1',
      new RetroSprint(`sprint-${number}`, number, `Спринт ${number}`, isCompleted),
    );

  const command = (text: string, sprintNumber = 1) => ({
    ...VERA,
    organizationId: 'org-1',
    projectId: 'project-1',
    sprintNumber,
    column: RetroColumns.WentWrong,
    text,
  });

  const read = (sprintNumber = 1) =>
    getRetro.execute({ ...VERA, organizationId: 'org-1', projectId: 'project-1', sprintNumber });

  it('adds a card of the current user and gives it back with what they may do', async () => {
    addSprint(1);

    await expect(addCard.execute(command(' Долгие сборки '))).resolves.toEqual({
      id: expect.any(String),
      column: 'went_wrong',
      text: 'Долгие сборки',
      author: { userId: 'vera', name: 'Вера', avatarUrl: null, formerMember: false },
      canEdit: true,
      canDelete: true,
    });
  });

  it('lists the cards of the sprint from the newest to the oldest', async () => {
    addSprint(1);
    await addCard.execute(command('Быстрые ревью'));
    await addCard.execute(command('Долгие сборки'));

    const { cards } = await read();

    expect(cards.map((card) => card.text)).toEqual(['Долгие сборки', 'Быстрые ревью']);
  });

  it('keeps the cards of one sprint out of the retro of another', async () => {
    addSprint(1);
    addSprint(2);
    await addCard.execute(command('Долгие сборки'));

    await expect(read(2)).resolves.toMatchObject({ cards: [] });
  });

  it('refuses a planned or an active sprint', async () => {
    addSprint(1, false);

    await expect(addCard.execute(command('Долгие сборки'))).rejects.toThrow(
      RetroSprintNotCompletedError,
    );
  });

  it('refuses a number that no sprint of the project has', async () => {
    await expect(addCard.execute(command('Долгие сборки', 99))).rejects.toThrow(
      RetroSprintNotFoundError,
    );
  });

  it('tells the other contexts that the retro of the project changed', async () => {
    addSprint(1);

    await addCard.execute(command('Долгие сборки'));

    expect(changed).toEqual([{ organizationId: 'org-1', projectId: 'project-1' }]);
  });

  it('tells nothing about a card that is refused', async () => {
    addSprint(1, false);

    await expect(addCard.execute(command('Долгие сборки'))).rejects.toThrow(
      RetroSprintNotCompletedError,
    );

    expect(changed).toEqual([]);
  });
});
