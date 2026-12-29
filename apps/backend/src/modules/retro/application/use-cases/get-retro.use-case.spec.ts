import { beforeEach, describe, expect, it } from 'vitest';
import {
  RetroSprintNotCompletedError,
  RetroSprintNotFoundError,
} from '../../domain/retro.errors.js';
import { RetroSprint } from '../../domain/retro-sprint.js';
import { InMemoryRetroAuthors } from '../../testing/in-memory-retro-authors.js';
import { InMemoryRetroRepository } from '../../testing/in-memory-retro.repository.js';
import { InMemoryRetroSprints } from '../../testing/in-memory-retro-sprints.js';
import { GetRetroUseCase } from './get-retro.use-case.js';
import { RetroCardViews } from './retro-card-views.js';

const COMMAND = {
  organizationId: 'org-1',
  projectId: 'project-1',
  sprintNumber: 1,
  userId: 'anna',
  isLead: true,
  canJoinRetro: true,
};

describe('GetRetroUseCase', () => {
  let sprints: InMemoryRetroSprints;
  let getRetro: GetRetroUseCase;

  beforeEach(() => {
    sprints = new InMemoryRetroSprints();
    getRetro = new GetRetroUseCase(
      sprints,
      new InMemoryRetroRepository(),
      new RetroCardViews(new InMemoryRetroAuthors()),
    );
  });

  const addSprint = (number = 1, isCompleted = true) =>
    sprints.add(
      'project-1',
      new RetroSprint(`sprint-${number}`, number, `Спринт ${number}`, isCompleted),
    );

  it('gives a completed sprint without cards an empty retro', async () => {
    addSprint();

    await expect(getRetro.execute(COMMAND)).resolves.toEqual({
      sprint: { number: 1, name: 'Спринт 1' },
      cards: [],
    });
  });

  it('refuses a planned or an active sprint', async () => {
    addSprint(1, false);

    await expect(getRetro.execute(COMMAND)).rejects.toThrow(RetroSprintNotCompletedError);
  });

  it('refuses a number that no sprint of the project has', async () => {
    addSprint();

    await expect(getRetro.execute({ ...COMMAND, sprintNumber: 99 })).rejects.toThrow(
      RetroSprintNotFoundError,
    );
  });
});
