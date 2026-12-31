import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, boardResponseSchema } from '@takt/contracts';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DAY_SECONDS } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { listeningUrl, ProjectStream } from '../../../../test/project-stream.js';
import { IssueActionHandlers } from '../../issues/application/issue-action-handlers.js';
import { ProjectChanges } from '../application/ports/project-changes.js';

const BOARD = '{"kind":"board"}';
const RETRO = '{"kind":"retro"}';

describe('project updates stream (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;
  let baseUrl: string;
  const streams: ProjectStream[] = [];
  /** The actions on these issues fail after every context has handled them. */
  const failingIssueIds = new Set<string>();

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
    baseUrl = await listeningUrl(app);
    // Registered after the handlers of the app, so the message is already planned when it fails.
    app.get(IssueActionHandlers).register((action) => {
      if (failingIssueIds.has(action.issueId)) throw new Error('the action fails');
      return Promise.resolve();
    });
  });

  afterEach(() => {
    for (const stream of streams.splice(0)) stream.close();
  });

  afterAll(async () => {
    await app.close();
  });

  const open = async (projectUrl: string, cookie: string[]) => {
    const stream = await ProjectStream.open(`${baseUrl}${projectUrl}/updates`, cookie);
    streams.push(stream);
    return stream;
  };

  /**
   * A project with the active "Спринт 1" that holds `<key>-1` and `<key>-2`, and `<key>-3` in the
   * backlog. The owner leads it.
   */
  const startedProject = async (owner: string[], orgId: string, key = 'TKT') => {
    await kit
      .send('post', `/api/organizations/${orgId}/projects`, owner)
      .send({ name: key, key })
      .expect(201);
    const url = `/api/organizations/${orgId}/projects/${key}`;
    const issueIds: string[] = [];
    for (const title of ['Первая', 'Вторая', 'Третья']) {
      const res = await kit
        .send('post', `${url}/issues`, owner)
        .send({ type: 'task', title })
        .expect(201);
      issueIds.push((res.body as { id: string }).id);
    }
    const sprint = await kit
      .send('post', `${url}/sprints`, owner)
      .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
      .expect(201);
    const sprintId = (sprint.body as { id: string }).id;
    for (const issueId of issueIds.slice(0, 2)) {
      await kit
        .send('put', `${url}/issues/${issueId}/backlog-position`, owner)
        .send({ sprintId, afterIssueId: null })
        .expect(204);
    }
    await kit
      .send('post', `${url}/sprints/${sprintId}/start`, owner)
      .send({ goal: 'Цель', startDate: '2027-01-04', endDate: '2027-01-17' })
      .expect(200);
    const move = (cookie: string[], number: number, status: string) =>
      kit.send('put', `${url}/issues/${key}-${number}/board-status`, cookie).send({ status });
    return { url, sprintId, issueIds, move };
  };

  /**
   * "Acme" with the Owner Anna, who leads `TKT`, and the Members Boris and Vera of `TKT`.
   */
  const world = async () => {
    const [anna, boris, vera] = await Promise.all(
      ['Анна', 'Борис', 'Вера'].map((name) => kit.signUp({ name })),
    );
    const org = await kit.createOrganization(anna!.cookie);
    await kit.addMember(org.id, boris!.email, 'member');
    await kit.addMember(org.id, vera!.email, 'member');
    const tkt = await startedProject(anna!.cookie, org.id);
    for (const person of [boris!, vera!]) {
      await kit
        .send('post', `${tkt.url}/members`, anna!.cookie)
        .send({
          membershipId: await kit.membershipIdOf(org.id, person.email),
          role: 'member',
          scrumRole: 'developer',
        })
        .expect(201);
    }
    return { org, anna: anna!, boris: boris!, vera: vera!, ...tkt };
  };

  describe('messages', () => {
    it('sends only the kind of the change within a second after a move on the board', async () => {
      const w = await world();
      const stream = await open(w.url, w.anna.cookie);

      await w.move(w.boris.cookie, 1, 'in_progress').expect(204);

      expect(await stream.next(1000)).toBe(BOARD);
    });

    it('sends the message when the change can already be read', async () => {
      const w = await world();
      const stream = await open(w.url, w.anna.cookie);
      const moving = w.move(w.boris.cookie, 1, 'review').then(() => undefined);

      expect(await stream.next(5000)).toBe(BOARD);
      const board = await kit.send('get', `${w.url}/board`, w.anna.cookie).expect(200);

      expect(boardResponseSchema.parse(board.body).issues).toContainEqual(
        expect.objectContaining({ key: 'TKT-1', status: 'review' }),
      );
      await moving;
    });

    it('sends nothing for an action that is rolled back', async () => {
      const w = await world();
      const stream = await open(w.url, w.anna.cookie);
      failingIssueIds.add(w.issueIds[0]!);

      await w.move(w.boris.cookie, 1, 'review').expect(500);
      // The next message is of the delete, so the failed move sent none.
      await kit.send('delete', `${w.url}/issues/TKT-2`, w.anna.cookie).expect(204);

      expect(await stream.next()).toBe(BOARD);
      await expect(stream.next(200)).rejects.toThrow('No message');
    });

    it('sends nothing for a change in the backlog and for a comment', async () => {
      const w = await world();
      const stream = await open(w.url, w.anna.cookie);

      await kit
        .send('patch', `${w.url}/issues/TKT-3`, w.boris.cookie)
        .send({ title: 'Новое название' })
        .expect(200);
      await kit
        .send('post', `${w.url}/issues/TKT-1/comments`, w.boris.cookie)
        .send({
          body: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Готово' }] }],
          },
        })
        .expect(201);
      await w.move(w.boris.cookie, 1, 'review').expect(204);

      expect(await stream.next()).toBe(BOARD);
      await expect(stream.next(200)).rejects.toThrow('No message');
    });

    it('keeps the changes of another project of the organization out of the stream', async () => {
      const w = await world();
      const web = await startedProject(w.anna.cookie, w.org.id, 'WEB');
      const stream = await open(w.url, w.anna.cookie);

      await web.move(w.anna.cookie, 1, 'review').expect(204);
      await w.move(w.boris.cookie, 1, 'review').expect(204);

      expect(await stream.next()).toBe(BOARD);
      await expect(stream.next(200)).rejects.toThrow('No message');
    });

    it('keeps two projects with the same key in two organizations apart', async () => {
      const w = await world();
      const olga = await kit.signUp({ name: 'Ольга' });
      const beta = await kit.createOrganization(olga.cookie, 'Beta');
      const betaProject = await startedProject(olga.cookie, beta.id);
      const stream = await open(w.url, w.anna.cookie);

      await betaProject.move(olga.cookie, 1, 'review').expect(204);
      await w.move(w.boris.cookie, 1, 'review').expect(204);

      expect(await stream.next()).toBe(BOARD);
      await expect(stream.next(200)).rejects.toThrow('No message');
    });
  });

  describe('retro messages', () => {
    /** Completes "Спринт 1", so its retro is open, and gives helpers for its cards. */
    const retroOf = async (w: Awaited<ReturnType<typeof world>>) => {
      await kit
        .send('post', `${w.url}/sprints/${w.sprintId}/complete`, w.anna.cookie)
        .send({ openIssuesTo: 'backlog' })
        .expect(200);
      const cards = `${w.url}/sprints/1/retro/cards`;
      const add = (cookie: string[], text: string) =>
        kit.send('post', cards, cookie).send({ column: 'went_wrong', text });
      const edit = (cookie: string[], id: string, text: string) =>
        kit.send('patch', `${cards}/${id}`, cookie).send({ text });
      const remove = (cookie: string[], id: string) => kit.send('delete', `${cards}/${id}`, cookie);
      return { add, edit, remove };
    };

    it('sends the kind after a card is added, edited and removed', async () => {
      const w = await world();
      const retro = await retroOf(w);
      const stream = await open(w.url, w.anna.cookie);

      const added = await retro.add(w.vera.cookie, 'Долгие сборки').expect(201);
      expect(await stream.next()).toBe(RETRO);

      const { id } = added.body as { id: string };
      await retro.edit(w.vera.cookie, id, 'Очень долгие сборки').expect(200);
      expect(await stream.next()).toBe(RETRO);

      await retro.remove(w.vera.cookie, id).expect(204);
      expect(await stream.next()).toBe(RETRO);
    });

    it('sends nothing for a refused change of a card', async () => {
      const w = await world();
      const retro = await retroOf(w);
      const added = await retro.add(w.vera.cookie, 'Долгие сборки').expect(201);
      const { id } = added.body as { id: string };
      const stream = await open(w.url, w.anna.cookie);

      await retro.edit(w.boris.cookie, id, 'Чужая правка').expect(403);
      await retro.remove(w.boris.cookie, id).expect(403);
      // The next message is of this card, so the refused changes sent none.
      await retro.add(w.vera.cookie, 'Быстрые ревью').expect(201);

      expect(await stream.next()).toBe(RETRO);
      await expect(stream.next(200)).rejects.toThrow('No message');
    });
  });

  describe('a client that leaves', () => {
    it('leaves no subscription of the project after it breaks the connection', async () => {
      const w = await world();
      const changes = app.get(ProjectChanges);
      const subscribe = changes.subscribe.bind(changes);
      const removed = vi.fn<(projectId: string) => void>();
      const spy = vi.spyOn(changes, 'subscribe').mockImplementation((projectId, subscriber) => {
        const remove = subscribe(projectId, subscriber);
        return () => {
          removed(projectId);
          remove();
        };
      });
      try {
        const stream = await open(w.url, w.anna.cookie);
        const [projectId] = spy.mock.calls[0]!;
        expect(removed).not.toHaveBeenCalled();

        stream.close();

        await vi.waitFor(() => expect(removed).toHaveBeenCalledWith(projectId));
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('access to the stream', () => {
    const refused = async (url: string, cookie: string[], status: number) => {
      const res = await kit.send('get', `${url}/updates`, cookie).expect(status);
      return apiErrorSchema.parse(res.body).code;
    };

    it('answers 401 to a guest', async () => {
      const w = await world();

      const res = await request(app.getHttpServer()).get(`${w.url}/updates`);

      expect(res.status).toBe(401);
    });

    it('answers 404 ORGANIZATION_NOT_FOUND to a user outside the organization', async () => {
      const w = await world();
      const olga = await kit.signUp({ name: 'Ольга' });

      expect(await refused(w.url, olga.cookie, 404)).toBe('ORGANIZATION_NOT_FOUND');
    });

    it('answers 404 PROJECT_NOT_FOUND to a project of another organization of the user', async () => {
      const w = await world();
      const beta = await kit.createOrganization(w.anna.cookie, 'Beta');
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, w.anna.cookie)
        .send({ name: 'Beta', key: 'BET' })
        .expect(201);

      const url = `/api/organizations/${w.org.id}/projects/BET`;

      expect(await refused(url, w.anna.cookie, 404)).toBe('PROJECT_NOT_FOUND');
    });
  });

  describe('access lost while the stream is open', () => {
    it('closes the stream of a removed member of the organization without the message', async () => {
      const w = await world();
      const stream = await open(w.url, w.vera.cookie);
      const veraId = await kit.membershipIdOf(w.org.id, w.vera.email);

      await kit
        .send('delete', `/api/organizations/${w.org.id}/members/${veraId}`, w.anna.cookie)
        .expect(204);
      await w.move(w.boris.cookie, 1, 'review').expect(204);

      expect(await stream.next()).toBeNull();
    });

    it('closes the stream of a signed out user at the next change', async () => {
      const w = await world();
      const stream = await open(w.url, w.vera.cookie);

      await kit.send('post', '/api/auth/sign-out', w.vera.cookie).expect(200);
      await w.move(w.boris.cookie, 1, 'review').expect(204);

      expect(await stream.next()).toBeNull();
    });

    it('keeps the stream of a member who is only removed from the project', async () => {
      const w = await world();
      const stream = await open(w.url, w.vera.cookie);
      const veraId = await kit.membershipIdOf(w.org.id, w.vera.email);

      await kit.send('delete', `${w.url}/members/${veraId}`, w.anna.cookie).expect(204);
      await w.move(w.boris.cookie, 1, 'review').expect(204);

      expect(await stream.next()).toBe(BOARD);
    });

    it('does not renew the session of the reader when it checks the access', async () => {
      const w = await world();
      const stream = await open(w.url, w.anna.cookie);
      const user = await kit.prisma.user.findFirstOrThrow({ where: { email: w.anna.email } });
      // Two days of the 30 are gone, so the next usual request would renew the session.
      const expiresAt = new Date(Date.now() + 28 * DAY_SECONDS * 1000);
      await kit.prisma.session.updateMany({ where: { userId: user.id }, data: { expiresAt } });
      const expiry = async () =>
        (await kit.prisma.session.findFirstOrThrow({ where: { userId: user.id } })).expiresAt;

      await w.move(w.boris.cookie, 1, 'review').expect(204);
      expect(await stream.next()).toBe(BOARD);

      expect(await expiry()).toEqual(expiresAt);
    });
  });
});
