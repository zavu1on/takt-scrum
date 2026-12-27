import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { PrismaStatusChangesQuery } from './prisma-status-changes.query.js';

const FROM = new Date('2027-01-10T00:00:00Z');
const TO = new Date('2027-01-13T00:00:00Z');
const INSIDE = new Date('2027-01-11T09:00:00Z');

describe('PrismaStatusChangesQuery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let query: PrismaStatusChangesQuery;

  type Project = { organizationId: string; projectId: string };

  const aUser = async (name: string) => {
    const id = newId();
    await prisma.user.create({
      data: { id, name, email: `${name}-${id}@example.com`, emailVerified: true, timezone: 'UTC' },
    });
    return id;
  };

  const anOrganization = async () => {
    const id = newId();
    await prisma.organization.create({
      data: { id, name: 'Acme', slug: `acme-${id.slice(-12)}`, timezone: 'UTC', workingDays: 31 },
    });
    return id;
  };

  const aProject = async (organizationId: string, key: string): Promise<Project> => {
    const projectId = newId();
    await prisma.project.create({
      data: { id: projectId, organizationId, name: key, key, defaultSprintDays: 14 },
    });
    return { organizationId, projectId };
  };

  const anIssue = async (
    project: Project,
    reporterId: string,
    number: number,
    deletedAt: Date | null = null,
  ) => {
    const id = newId();
    await prisma.issue.create({
      data: {
        id,
        organizationId: project.organizationId,
        projectId: project.projectId,
        number,
        type: 'story',
        title: `Issue ${number}`,
        status: 'review',
        priority: 'high',
        reporterId,
        backlogRank: `i${String(number).padStart(5, '0')}`,
        statusChangedAt: new Date(),
        deletedAt,
      },
    });
    return { ...project, issueId: id };
  };

  const anEvent = async (
    issue: Project & { issueId: string },
    actorId: string,
    {
      at = INSIDE,
      type = 'issue_updated',
      payload = { field: 'status', from: 'todo', to: 'in_progress' } as object,
    } = {},
  ) => {
    const id = newId();
    await prisma.activityEvent.create({
      data: { id, ...issue, actorId, type, payload, createdAt: at },
    });
    return id;
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    query = new PrismaStatusChangesQuery(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives each status change with the number, title and status the issue has now', async () => {
    const boris = await aUser('boris');
    const project = await aProject(await anOrganization(), 'TKT');
    const issue = await anIssue(project, boris, 7);
    const first = await anEvent(issue, boris);
    const second = await anEvent(issue, boris, { at: new Date('2027-01-11T10:00:00Z') });

    const changes = await query.byActor(project.projectId, boris, FROM, TO);

    const facts = { issueId: issue.issueId, number: 7, title: 'Issue 7', status: 'review' };
    expect(changes.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual([
      { ...facts, id: first, occurredAt: INSIDE },
      { ...facts, id: second, occurredAt: new Date('2027-01-11T10:00:00Z') },
    ]);
  });

  it('takes only status changes of the actor on live issues of the project in the window', async () => {
    const boris = await aUser('boris');
    const anna = await aUser('anna');
    const organizationId = await anOrganization();
    const project = await aProject(organizationId, 'TKT');
    const other = await aProject(organizationId, 'WEB');
    const issue = await anIssue(project, boris, 1);
    const deleted = await anIssue(project, boris, 2, INSIDE);
    const atFrom = await anEvent(issue, boris, { at: FROM });
    await anEvent(issue, anna);
    await anEvent(issue, boris, { payload: { field: 'storyPoints', from: 1, to: 2 } });
    await anEvent(issue, boris, { type: 'issue_created', payload: {} });
    await anEvent(issue, boris, { at: new Date(FROM.getTime() - 1) });
    await anEvent(issue, boris, { at: TO });
    await anEvent(deleted, boris);
    await anEvent(await anIssue(other, boris, 1), boris);

    const changes = await query.byActor(project.projectId, boris, FROM, TO);

    expect(changes.map((change) => change.id)).toEqual([atFrom]);
  });
});
