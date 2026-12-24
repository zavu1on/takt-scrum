import type { INestApplication } from '@nestjs/common';
import { myIssuesResponseSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

interface IssueOptions {
  title?: string;
  type?: 'task' | 'epic';
  status?: 'todo' | 'in_progress' | 'review' | 'done';
  priority?: 'urgent' | 'high' | 'medium' | 'low';
  /** Anna is the assignee unless a user id or `null` is given. */
  assigneeId?: string | null;
  sprintId?: string;
}

describe('my issues of an organization (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** "Acme" with the Owner Anna, who leads the listed projects. */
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
    const userIdOf = async (email: string) =>
      (await kit.prisma.user.findFirstOrThrow({ where: { email } })).id;
    const annaId = await userIdOf(anna.email);

    const plan = async (key: string, name: string) => {
      const res = await kit
        .send('post', `${base}/projects/${key}/sprints`, anna.cookie)
        .send({ name, startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(201);
      return res.body.id as string;
    };
    const start = async (key: string, sprintId: string) => {
      await kit
        .send('post', `${base}/projects/${key}/sprints/${sprintId}/start`, anna.cookie)
        .send({ goal: 'Цель', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(200);
    };
    /** Creates an issue with the next number of the project and returns its reference and id. */
    const addIssue = async (key: string, options: IssueOptions = {}) => {
      const issues = `${base}/projects/${key}/issues`;
      const created = await kit
        .send('post', issues, anna.cookie)
        .send({ type: options.type ?? 'task', title: options.title ?? 'Задача' })
        .expect(201);
      const id = created.body.id as string;
      const ref = `${key}-${created.body.number as number}`;
      if (options.sprintId !== undefined) {
        await kit
          .send('put', `${issues}/${id}/backlog-position`, anna.cookie)
          .send({ sprintId: options.sprintId, afterIssueId: null })
          .expect(204);
      }
      const assigneeId = options.assigneeId === undefined ? annaId : options.assigneeId;
      await kit
        .send('patch', `${issues}/${ref}`, anna.cookie)
        .send({ assigneeId, status: options.status, priority: options.priority })
        .expect(200);
      return { id, ref };
    };
    const read = async (cookie = anna.cookie) => {
      const res = await kit.send('get', `${base}/my-issues`, cookie).expect(200);
      return myIssuesResponseSchema.parse(res.body).issues;
    };
    const keysOf = async () => (await read()).map((issue) => issue.key);
    return { org, anna, base, userIdOf, plan, start, addIssue, read, keysOf };
  };

  it('returns the issues of two projects with their projects and active sprints', async () => {
    const w = await world('TKT', 'WEB');
    const sprintId = await w.plan('TKT', 'Спринт 1');
    const issue = await w.addIssue('TKT', { title: 'Онбординг', sprintId });
    await w.start('TKT', sprintId);
    await kit
      .send('put', `${w.base}/projects/TKT/issues/${issue.ref}/board-status`, w.anna.cookie)
      .send({ status: 'in_progress' })
      .expect(204);
    await w.addIssue('WEB', { status: 'todo' });

    const issues = await w.read();

    expect(issues).toMatchObject([
      {
        id: issue.id,
        key: 'TKT-1',
        number: 1,
        type: 'task',
        title: 'Онбординг',
        status: 'in_progress',
        priority: 'medium',
        storyPoints: null,
        blocker: null,
        projectKey: 'TKT',
        activeSprint: { number: 1, name: 'Спринт 1' },
      },
      { key: 'WEB-1', projectKey: 'WEB', status: 'todo', activeSprint: null },
    ]);
  });

  it('leaves out done and deleted issues and issues that are not assigned to the user', async () => {
    const w = await world('TKT');
    const boris = await kit.signUp({ name: 'Борис' });
    await kit.addMember(w.org.id, boris.email, 'member');
    const borisMembership = await kit.membershipIdOf(w.org.id, boris.email);
    await kit
      .send('post', `${w.base}/projects/TKT/members`, w.anna.cookie)
      .send({ membershipId: borisMembership, role: 'member' })
      .expect(201);
    await w.addIssue('TKT', { status: 'done' });
    const deleted = await w.addIssue('TKT');
    await kit
      .send('delete', `${w.base}/projects/TKT/issues/${deleted.ref}`, w.anna.cookie)
      .expect(204);
    await w.addIssue('TKT', { status: 'review' });
    await w.addIssue('TKT', { assigneeId: await w.userIdOf(boris.email) });
    await w.addIssue('TKT', { assigneeId: null });

    expect(await w.keysOf()).toEqual(['TKT-3']);
  });

  it('returns an epic and an issue of a planned sprint without an active sprint', async () => {
    const w = await world('TKT');
    await w.addIssue('TKT', { type: 'epic' });
    const sprintId = await w.plan('TKT', 'Спринт 2');
    await w.addIssue('TKT', { sprintId });

    const issues = await w.read();

    expect(issues.map(({ key, activeSprint }) => [key, activeSprint]).toSorted()).toEqual([
      ['TKT-1', null],
      ['TKT-2', null],
    ]);
  });

  it('returns the reason of a blocked issue and the issue that blocks it', async () => {
    const w = await world('TKT');
    const issue = await w.addIssue('TKT');
    const blocking = await w.addIssue('TKT', { title: 'Доступ', assigneeId: null });
    await kit
      .send('put', `${w.base}/projects/TKT/issues/${issue.ref}/blocker`, w.anna.cookie)
      .send({ reason: 'Ждём доступ', blockingIssueId: blocking.id })
      .expect(200);

    const [view] = await w.read();

    expect(view?.blocker).toEqual({
      reason: 'Ждём доступ',
      blockingIssue: { id: blocking.id, key: 'TKT-2', title: 'Доступ' },
    });
  });

  it('returns an empty list to a Member without assigned issues', async () => {
    const w = await world('TKT');
    await w.addIssue('TKT');
    const gleb = await kit.signUp({ name: 'Глеб' });
    await kit.addMember(w.org.id, gleb.email, 'member');

    expect(await w.read(gleb.cookie)).toEqual([]);
  });

  it('puts an issue of an active sprint before a more urgent issue of the backlog', async () => {
    const w = await world('TKT', 'WEB');
    const sprintId = await w.plan('TKT', 'Спринт 1');
    await w.addIssue('TKT', { priority: 'low', sprintId });
    await w.start('TKT', sprintId);
    await w.addIssue('WEB', { priority: 'urgent' });

    expect(await w.keysOf()).toEqual(['TKT-1', 'WEB-1']);
  });

  it('orders the issues of one group by priority', async () => {
    const w = await world('TKT', 'WEB');
    await w.addIssue('TKT', { priority: 'low' });
    await w.addIssue('TKT', { priority: 'medium' });
    await w.addIssue('WEB', { priority: 'urgent' });
    await w.addIssue('WEB', { priority: 'high' });

    expect(await w.keysOf()).toEqual(['WEB-1', 'WEB-2', 'TKT-2', 'TKT-1']);
  });

  it('puts the issue changed later first among issues of equal priority', async () => {
    const w = await world('TKT');
    const older = await w.addIssue('TKT');
    const newer = await w.addIssue('TKT');
    // The times are set directly, because the clock of the machine may step between requests.
    const changedAt = (id: string, updatedAt: string) =>
      kit.prisma.issue.update({ where: { id }, data: { updatedAt: new Date(updatedAt) } });
    await changedAt(older.id, '2027-01-06T10:00:00Z');
    await changedAt(newer.id, '2027-01-05T10:00:00Z');

    expect(await w.keysOf()).toEqual(['TKT-1', 'TKT-2']);

    // The other way round, so that the order of creation cannot explain the result.
    await changedAt(newer.id, '2027-01-07T10:00:00Z');
    expect(await w.keysOf()).toEqual(['TKT-2', 'TKT-1']);
  });

  it('leaves out the issues of an archived project', async () => {
    const w = await world('TKT', 'OLD');
    await w.addIssue('TKT');
    const sprintId = await w.plan('OLD', 'Спринт 1');
    await w.addIssue('OLD', { sprintId });
    await w.start('OLD', sprintId);
    // No route archives a project yet.
    await kit.prisma.project.updateMany({
      where: { organizationId: w.org.id, key: 'OLD' },
      data: { archivedAt: new Date() },
    });

    expect(await w.keysOf()).toEqual(['TKT-1']);
  });
});
