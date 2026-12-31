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
import { InMemoryRetroSprints } from '../../testing/in-memory-retro-sprints.js';
import { InMemoryRetroRepository } from '../../testing/in-memory-retro.repository.js';
import { RetroChangeHandlers, type RetroChange } from '../retro-change-handlers.js';
import { DeleteRetroCardUseCase } from './delete-retro-card.use-case.js';

describe('DeleteRetroCardUseCase', () => {
  let retros: InMemoryRetroRepository;
  let deleteCard: DeleteRetroCardUseCase;
  let changed: RetroChange[];

  beforeEach(async () => {
    const sprints = new InMemoryRetroSprints();
    sprints.add('project-1', new RetroSprint('sprint-1', 1, 'Спринт 1', true));
    sprints.add('project-1', new RetroSprint('sprint-2', 2, 'Спринт 2', false));
    retros = new InMemoryRetroRepository();
    changed = [];
    const handlers = new RetroChangeHandlers();
    handlers.register(async (change) => {
      changed.push(change);
    });
    deleteCard = new DeleteRetroCardUseCase(sprints, retros, new ImmediateUnitOfWork(), handlers);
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
  };

  const cards = () => retros.listCards('org-1', 'sprint-1');

  it('removes a card of the current user, so that removing it again finds nothing', async () => {
    await deleteCard.execute(command);

    await expect(cards()).resolves.toEqual([]);
    await expect(deleteCard.execute(command)).rejects.toThrow(RetroCardNotFoundError);
  });

  it('lets a Lead remove a card of someone else', async () => {
    await deleteCard.execute({ ...command, userId: 'anna', isLead: true });

    await expect(cards()).resolves.toEqual([]);
  });

  it('refuses another Member and keeps the card', async () => {
    await expect(deleteCard.execute({ ...command, userId: 'dina' })).rejects.toThrow(
      RetroCardNotAuthorError,
    );
    await expect(cards()).resolves.toHaveLength(1);
  });

  it('refuses a planned or an active sprint', async () => {
    await expect(deleteCard.execute({ ...command, sprintNumber: 2 })).rejects.toThrow(
      RetroSprintNotCompletedError,
    );
  });

  it('refuses a number that no sprint of the project has', async () => {
    await expect(deleteCard.execute({ ...command, sprintNumber: 99 })).rejects.toThrow(
      RetroSprintNotFoundError,
    );
  });

  it('tells the other contexts that the retro of the project changed', async () => {
    await deleteCard.execute(command);

    expect(changed).toEqual([{ organizationId: 'org-1', projectId: 'project-1' }]);
  });

  it('tells nothing about a change that is refused', async () => {
    await expect(deleteCard.execute({ ...command, userId: 'anna' })).rejects.toThrow(
      RetroCardNotAuthorError,
    );

    expect(changed).toEqual([]);
  });
});
