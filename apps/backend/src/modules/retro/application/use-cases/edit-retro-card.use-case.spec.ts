import { beforeEach, describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork } from '../../../organizations/testing/immediate-unit-of-work.js';
import { RetroCardText } from '../../domain/retro-card-text.js';
import { RetroColumns } from '../../domain/retro-columns.js';
import { RetroSprint } from '../../domain/retro-sprint.js';
import {
  RetroCardNotAuthorError,
  RetroCardNotFoundError,
  RetroSprintNotCompletedError,
  RetroSprintNotFoundError,
} from '../../domain/retro.errors.js';
import { InMemoryRetroAuthors } from '../../testing/in-memory-retro-authors.js';
import { InMemoryRetroSprints } from '../../testing/in-memory-retro-sprints.js';
import { InMemoryRetroRepository } from '../../testing/in-memory-retro.repository.js';
import { RetroChangeHandlers, type RetroChange } from '../retro-change-handlers.js';
import { EditRetroCardUseCase } from './edit-retro-card.use-case.js';
import { RetroCardViews } from './retro-card-views.js';

describe('EditRetroCardUseCase', () => {
  let retros: InMemoryRetroRepository;
  let editCard: EditRetroCardUseCase;
  let changed: RetroChange[];

  beforeEach(async () => {
    const sprints = new InMemoryRetroSprints();
    sprints.add('project-1', new RetroSprint('sprint-1', 1, 'Спринт 1', true));
    sprints.add('project-1', new RetroSprint('sprint-2', 2, 'Спринт 2', true));
    sprints.add('project-1', new RetroSprint('sprint-3', 3, 'Спринт 3', false));
    retros = new InMemoryRetroRepository();
    const authors = new InMemoryRetroAuthors();
    authors.add({ userId: 'vera', name: 'Вера', avatarUrl: null });
    changed = [];
    const handlers = new RetroChangeHandlers();
    handlers.register(async (change) => {
      changed.push(change);
    });
    editCard = new EditRetroCardUseCase(
      sprints,
      retros,
      new RetroCardViews(authors),
      new ImmediateUnitOfWork(),
      handlers,
    );
    const retro = await retros.openForUpdate({
      id: 'retro-1',
      organizationId: 'org-1',
      sprintId: 'sprint-1',
    });
    await retros.addCard(
      retro.addCard({
        id: 'card-1',
        column: RetroColumns.WentWrong,
        text: RetroCardText.create('Долгие сборки'),
        authorId: 'vera',
      }),
    );
  });

  const command = {
    organizationId: 'org-1',
    projectId: 'project-1',
    sprintNumber: 1,
    cardId: 'card-1',
    userId: 'vera',
    isLead: false,
    canJoinRetro: true,
    text: ' Сборка идёт 40 минут ',
  };

  const storedText = async () => (await retros.listCards('org-1', 'sprint-1'))[0]!.text.value;

  it('changes the text of a card of the current user', async () => {
    await expect(editCard.execute(command)).resolves.toMatchObject({
      id: 'card-1',
      column: 'went_wrong',
      text: 'Сборка идёт 40 минут',
      author: { name: 'Вера' },
    });
    await expect(storedText()).resolves.toBe('Сборка идёт 40 минут');
  });

  it('refuses a Lead who is not the author', async () => {
    await expect(editCard.execute({ ...command, userId: 'anna', isLead: true })).rejects.toThrow(
      RetroCardNotAuthorError,
    );
    await expect(storedText()).resolves.toBe('Долгие сборки');
  });

  it.each([
    ['of another sprint', { sprintNumber: 2 }],
    ['of another organization', { organizationId: 'org-2' }],
    ['that does not exist', { cardId: 'card-99' }],
  ])('does not find a card %s', async (_name, change) => {
    await expect(editCard.execute({ ...command, ...change })).rejects.toThrow(
      RetroCardNotFoundError,
    );
    await expect(storedText()).resolves.toBe('Долгие сборки');
  });

  it('refuses a planned or an active sprint', async () => {
    await expect(editCard.execute({ ...command, sprintNumber: 3 })).rejects.toThrow(
      RetroSprintNotCompletedError,
    );
  });

  it('refuses a number that no sprint of the project has', async () => {
    await expect(editCard.execute({ ...command, sprintNumber: 99 })).rejects.toThrow(
      RetroSprintNotFoundError,
    );
  });

  it('tells the other contexts that the retro of the project changed', async () => {
    await editCard.execute(command);

    expect(changed).toEqual([{ organizationId: 'org-1', projectId: 'project-1' }]);
  });

  it('tells nothing about a change that is refused', async () => {
    await expect(editCard.execute({ ...command, userId: 'anna' })).rejects.toThrow(
      RetroCardNotAuthorError,
    );

    expect(changed).toEqual([]);
  });
});
