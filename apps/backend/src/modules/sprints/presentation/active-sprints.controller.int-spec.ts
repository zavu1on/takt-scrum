import type { INestApplication } from '@nestjs/common';
import { activeSprintsResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { SprintPulseMeter } from '../../pulse/application/sprint-pulse-meter.js';

describe('active sprints of an organization (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** "Acme" with the Owner Anna, who creates the projects in the given order. */
  const world = async (...keys: string[]) => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const base = `/api/organizations/${org.id}`;
    for (const key of keys) {
      await kit
        .send('post', `${base}/projects`, anna.cookie)
        .send({ name: `Проект ${key}`, key })
        .expect(201);
    }

    /** Creates a planned sprint. */
    const plan = async (key: string, name: string) => {
      const res = await kit
        .send('post', `${base}/projects/${key}/sprints`, anna.cookie)
        .send({ name, startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(201);
      return res.body.id as string;
    };
    /** Creates an issue and moves it into the sprint. */
    const addIssue = async (key: string, sprintId: string, storyPoints?: number) => {
      const issues = `${base}/projects/${key}/issues`;
      const created = await kit
        .send('post', issues, anna.cookie)
        .send({ type: 'task', title: 'Задача', storyPoints })
        .expect(201);
      await kit
        .send('put', `${issues}/${created.body.id}/backlog-position`, anna.cookie)
        .send({ sprintId, afterIssueId: null })
        .expect(204);
      return `${key}-${created.body.number as number}`;
    };
    const start = async (key: string, sprintId: string, goal: string) => {
      await kit
        .send('post', `${base}/projects/${key}/sprints/${sprintId}/start`, anna.cookie)
        .send({ goal, startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(200);
    };
    /** Plans a sprint with one issue and starts it. */
    const activate = async (key: string, name = 'Спринт 1') => {
      const sprintId = await plan(key, name);
      await addIssue(key, sprintId);
      await start(key, sprintId, 'Цель');
      return sprintId;
    };
    const read = async (cookie = anna.cookie) => {
      const res = await kit.send('get', `${base}/active-sprints`, cookie).expect(200);
      return activeSprintsResponseSchema.parse(res.body).sprints;
    };
    return { org, anna, base, plan, addIssue, start, activate, read };
  };

  it('returns the active sprints of two projects with their projects and progress', async () => {
    const w = await world('TKT', 'WEB');
    const sprintId = await w.plan('TKT', 'Спринт 1');
    const done = await w.addIssue('TKT', sprintId, 5);
    await w.addIssue('TKT', sprintId, 3);
    await w.addIssue('TKT', sprintId);
    await w.start('TKT', sprintId, 'Запустить онбординг');
    await kit
      .send('put', `${w.base}/projects/TKT/issues/${done}/board-status`, w.anna.cookie)
      .send({ status: 'done' })
      .expect(204);
    await w.activate('WEB', 'Спринт 4');

    const sprints = await w.read();

    const byKey = new Map(sprints.map((item) => [item.project.key, item]));
    expect(sprints).toHaveLength(2);
    expect(byKey.get('TKT')).toMatchObject({
      project: { key: 'TKT', name: 'Проект TKT' },
      sprint: {
        id: sprintId,
        number: 1,
        name: 'Спринт 1',
        status: 'active',
        goal: 'Запустить онбординг',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      },
      progress: { issues: 3, doneIssues: 1, points: 8, donePoints: 5, unestimatedIssues: 1 },
    });
    expect(byKey.get('WEB')).toMatchObject({
      project: { key: 'WEB', name: 'Проект WEB' },
      sprint: { name: 'Спринт 4', status: 'active' },
    });
  });

  it('gives a Member outside the projects the Pulse of each sprint, as the sprint page does', async () => {
    const w = await world('TKT', 'WEB');
    // Monday 11 January, the middle of the sprint.
    const now = '2027-01-11T09:00:00Z';
    const tkt = await w.plan('TKT', 'Спринт 1');
    const done = [await w.addIssue('TKT', tkt, 5), await w.addIssue('TKT', tkt, 2)];
    await w.addIssue('TKT', tkt, 13);
    await w.start('TKT', tkt, 'Цель');
    for (const key of done) {
      await kit
        .send('put', `${w.base}/projects/TKT/issues/${key}/board-status`, w.anna.cookie)
        .send({ status: 'done' })
        .expect(204);
    }
    const web = await w.plan('WEB', 'Спринт 4');
    const half = await w.addIssue('WEB', web, 8);
    await w.addIssue('WEB', web, 8);
    await w.start('WEB', web, 'Цель');
    await kit
      .send('put', `${w.base}/projects/WEB/issues/${half}/board-status`, w.anna.cookie)
      .send({ status: 'done' })
      .expect(204);
    const gleb = await kit.signUp({ name: 'Глеб' });
    await kit.addMember(w.org.id, gleb.email, 'member');

    const res = await kit
      .send('get', `${w.base}/active-sprints`, gleb.cookie)
      .set('X-Takt-Now', now)
      .expect(200);
    const sprints = activeSprintsResponseSchema.parse(res.body).sprints;

    expect(Object.fromEntries(sprints.map((item) => [item.project.key, item.pulse]))).toEqual({
      TKT: { score: 79, zone: 'skip' },
      WEB: { score: 100, zone: 'steady' },
    });
    for (const { project, sprint, pulse } of sprints) {
      const page = await kit
        .send('get', `${w.base}/projects/${project.key}/sprints/${sprint.id}/pulse`, gleb.cookie)
        .set('X-Takt-Now', now)
        .expect(200);
      expect(page.body).toMatchObject(pulse);
    }
  });

  it('shows the saved Pulse of each sprint without measuring them again', async () => {
    const w = await world('TKT', 'WEB');
    const now = '2027-01-11T09:00:00Z';
    /** An active sprint of two issues of 5 SP, the first one done. */
    const halfDone = async (key: string) => {
      const sprintId = await w.plan(key, 'Спринт 1');
      const issues = [await w.addIssue(key, sprintId, 5), await w.addIssue(key, sprintId, 5)];
      await w.start(key, sprintId, 'Цель');
      const move = (issue: string, status: string) =>
        kit
          .send('put', `${w.base}/projects/${key}/issues/${issue}/board-status`, w.anna.cookie)
          .send({ status })
          .expect(204);
      await move(issues[0]!, 'done');
      return { sprintId, issues, move };
    };
    const tkt = await halfDone('TKT');
    const web = await halfDone('WEB');
    await tkt.move(tkt.issues[1]!, 'in_progress');
    await kit
      .send('put', `${w.base}/projects/TKT/issues/${tkt.issues[1]}/blocker`, w.anna.cookie)
      .send({ reason: 'Жду доступ', blockingIssueId: null })
      .expect(200);
    const page = async (key: string, sprintId: string) => {
      const res = await kit
        .send('get', `${w.base}/projects/${key}/sprints/${sprintId}/pulse`, w.anna.cookie)
        .set('X-Takt-Now', now)
        .expect(200);
      return res.body as { score: number; zone: string };
    };
    const pages = [await page('TKT', tkt.sprintId), await page('WEB', web.sprintId)];
    const measure = vi.spyOn(app.get(SprintPulseMeter), 'measure');

    const res = await kit
      .send('get', `${w.base}/active-sprints`, w.anna.cookie)
      .set('X-Takt-Now', now)
      .expect(200);
    const measurements = measure.mock.calls.length;
    measure.mockRestore();

    const { sprints } = activeSprintsResponseSchema.parse(res.body);
    const cards = Object.fromEntries(sprints.map((item) => [item.project.key, item.pulse]));
    expect(cards).toEqual({
      TKT: { score: 76, zone: 'skip' },
      WEB: { score: 100, zone: 'steady' },
    });
    expect(pages).toMatchObject([cards.TKT, cards.WEB]);
    expect(measurements).toBe(0);
  });

  it('returns an empty list when a project has only a completed and a planned sprint', async () => {
    const w = await world('TKT');
    const sprintId = await w.activate('TKT');
    await kit
      .send('post', `${w.base}/projects/TKT/sprints/${sprintId}/complete`, w.anna.cookie)
      .send({ openIssuesTo: 'backlog' })
      .expect(200);
    await w.plan('TKT', 'Спринт 2');

    expect(await w.read()).toEqual([]);
  });

  it('shows a Member the sprint of a project that he is not in', async () => {
    const w = await world('TKT');
    await w.activate('TKT');
    const gleb = await kit.signUp({ name: 'Глеб' });
    await kit.addMember(w.org.id, gleb.email, 'member');

    const sprints = await w.read(gleb.cookie);

    expect(sprints.map((item) => [item.project.key, item.sprint.name])).toEqual([
      ['TKT', 'Спринт 1'],
    ]);
  });

  it('orders the sprints as the project list of the user, the latest opened first', async () => {
    const w = await world('AAA', 'BBB', 'CCC');
    for (const key of ['AAA', 'BBB', 'CCC']) {
      await w.activate(key);
    }
    for (const key of ['AAA', 'BBB']) {
      await kit.send('put', `${w.base}/projects/${key}/visit`, w.anna.cookie).expect(204);
    }

    const sprints = await w.read();

    expect(sprints.map((item) => item.project.key)).toEqual(['BBB', 'AAA', 'CCC']);
  });

  it('leaves out the sprint of an archived project', async () => {
    const w = await world('TKT', 'OLD');
    await w.activate('TKT');
    await w.activate('OLD');
    // No route archives a project yet.
    await kit.prisma.project.updateMany({
      where: { organizationId: w.org.id, key: 'OLD' },
      data: { archivedAt: new Date() },
    });

    const sprints = await w.read();

    expect(sprints.map((item) => item.project.key)).toEqual(['TKT']);
  });
});
