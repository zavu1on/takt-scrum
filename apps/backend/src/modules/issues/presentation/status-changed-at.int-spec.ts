import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

/** A moment of Monday 4 January 2027, the working day of the scenarios. */
const at = (time: string) => `2027-01-04T${time}:00.000Z`;

describe('issue status change time (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** Anna creates `TKT-1` at 10:00 and, if asked, puts it into the started sprint in `todo`. */
  const world = async (options: { inSprint: boolean }) => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const project = `/api/organizations/${org.id}/projects/TKT`;
    const send = (method: 'post' | 'put' | 'patch', url: string, time: string, body: object) =>
      kit.send(method, url, anna.cookie).set('X-Takt-Now', at(time)).send(body);
    await send('post', `/api/organizations/${org.id}/projects`, '09:00', {
      name: 'TKT',
      key: 'TKT',
    }).expect(201);
    const created = await send('post', `${project}/issues`, '10:00', {
      type: 'task',
      title: 'Настроить CI',
    }).expect(201);
    const issueId = created.body.id as string;
    if (options.inSprint) {
      const sprint = await send('post', `${project}/sprints`, '10:00', {
        name: 'Спринт 1',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      }).expect(201);
      await send('put', `${project}/issues/${issueId}/backlog-position`, '10:00', {
        sprintId: sprint.body.id,
        afterIssueId: null,
      }).expect(204);
      await send('patch', `${project}/issues/TKT-1`, '10:00', { status: 'todo' }).expect(200);
      await send('post', `${project}/sprints/${sprint.body.id}/start`, '10:00', {
        goal: 'Цель',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      }).expect(200);
    }
    const stored = async () =>
      (
        await kit.prisma.issue.findUniqueOrThrow({ where: { id: issueId } })
      ).statusChangedAt.toISOString();
    return { anna, org, project, issueId, send, stored };
  };

  it('stores the creation time of a new issue, the same as in its history', async () => {
    const w = await world({ inSprint: false });

    expect(await w.stored()).toBe(at('10:00'));
    const event = await kit.prisma.activityEvent.findFirstOrThrow({
      where: { issueId: w.issueId, type: 'issue_created' },
    });
    expect(event.createdAt.toISOString()).toBe(at('10:00'));
  });

  it('stores the time of a status change on the board and then in the card', async () => {
    const w = await world({ inSprint: true });

    await w
      .send('put', `${w.project}/issues/TKT-1/board-status`, '11:00', { status: 'in_progress' })
      .expect(204);
    expect(await w.stored()).toBe(at('11:00'));

    await w.send('patch', `${w.project}/issues/TKT-1`, '12:00', { status: 'review' }).expect(200);
    expect(await w.stored()).toBe(at('12:00'));
  });

  it('keeps the time through changes without a status change', async () => {
    const w = await world({ inSprint: true });
    const url = `${w.project}/issues/TKT-1`;
    await w.send('put', `${url}/board-status`, '11:00', { status: 'in_progress' }).expect(204);

    const annaId = (await kit.prisma.user.findFirstOrThrow({ where: { email: w.anna.email } })).id;
    await w.send('patch', url, '15:00', { assigneeId: annaId, storyPoints: 5 }).expect(200);
    await w.send('put', `${url}/board-status`, '15:00', { status: 'in_progress' }).expect(204);
    await w
      .send('put', `${url}/blocker`, '15:00', { reason: 'Жду доступ', blockingIssueId: null })
      .expect(200);
    await w
      .send('post', `${url}/comments`, '15:00', {
        body: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Привет' }] }],
        },
      })
      .expect(201);
    await w
      .send('put', `${w.project}/issues/${w.issueId}/backlog-position`, '15:00', {
        sprintId: null,
        afterIssueId: null,
      })
      .expect(204);

    const issue = await kit.prisma.issue.findUniqueOrThrow({ where: { id: w.issueId } });
    expect(issue).toMatchObject({ assigneeId: annaId, storyPoints: 5, sprintId: null });
    expect(issue.blockedReason).toBe('Жду доступ');
    expect(await w.stored()).toBe(at('11:00'));
  });
});
