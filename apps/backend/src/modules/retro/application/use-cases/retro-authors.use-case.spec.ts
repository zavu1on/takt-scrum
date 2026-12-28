import { beforeEach, describe, expect, it } from 'vitest';
import { RetroCardText } from '../../domain/retro-card-text.js';
import { RetroColumns } from '../../domain/retro-columns.js';
import { RetroSprint } from '../../domain/retro-sprint.js';
import { InMemoryRetroAuthors } from '../../testing/in-memory-retro-authors.js';
import { InMemoryRetroSprints } from '../../testing/in-memory-retro-sprints.js';
import { InMemoryRetroRepository } from '../../testing/in-memory-retro.repository.js';
import { GetRetroUseCase } from './get-retro.use-case.js';
import { RetroCardViews } from './retro-card-views.js';

describe('GetRetroUseCase, authors of cards', () => {
  let retros: InMemoryRetroRepository;
  let authors: InMemoryRetroAuthors;
  let getRetro: GetRetroUseCase;

  beforeEach(() => {
    const sprints = new InMemoryRetroSprints();
    sprints.add('project-1', new RetroSprint('sprint-1', 1, 'Спринт 1', true));
    retros = new InMemoryRetroRepository();
    authors = new InMemoryRetroAuthors();
    getRetro = new GetRetroUseCase(sprints, retros, new RetroCardViews(authors));
  });

  const cardOfVera = async () => {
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
  };

  const read = async () => {
    const { cards } = await getRetro.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      sprintNumber: 1,
      userId: 'anna',
      isLead: true,
      canJoinRetro: true,
    });
    return cards;
  };

  it('marks an author who left the organization as a former member', async () => {
    authors.add({ userId: 'vera', name: 'Вера', avatarUrl: null }, { isActiveMember: false });
    await cardOfVera();

    await expect(read()).resolves.toMatchObject([{ author: { name: 'Вера', formerMember: true } }]);
  });

  it('keeps the card of a deleted account with an empty author', async () => {
    await cardOfVera();

    await expect(read()).resolves.toMatchObject([{ text: 'Долгие сборки', author: null }]);
  });
});
