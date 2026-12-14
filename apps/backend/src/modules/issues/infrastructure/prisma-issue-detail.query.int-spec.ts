import { IssueRefById, IssueRefByNumber } from '../domain/issue-ref.js';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { IssueTypes } from '../domain/issue-enums.js';
import { Label } from '../domain/label.js';
import { anIssue } from '../testing/issue.factory.js';
import { AuthIssueUserDirectory } from './auth-issue-user-directory.js';
import { PrismaIssueDetailQuery } from './prisma-issue-detail.query.js';
import { PrismaIssueRepository } from './prisma-issue.repository.js';
import { PrismaLabelRepository } from './prisma-label.repository.js';

describe('PrismaIssueDetailQuery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let query: PrismaIssueDetailQuery;
  let issues: PrismaIssueRepository;
  let labels: PrismaLabelRepository;
  let userId: string;
  let project: { organizationId: string; projectId: string };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    query = new PrismaIssueDetailQuery(prisma);
    issues = new PrismaIssueRepository(prisma);
    labels = new PrismaLabelRepository(prisma);
    userId = newId();
    await prisma.user.create({
      data: {
        id: userId,
        name: 'Анна',
        email: `anna-${userId}@example.com`,
        emailVerified: true,
        avatarUrl: 'https://example.com/anna.webp',
        timezone: 'UTC',
      },
    });
    const organizationId = newId();
    await prisma.organization.create({
      data: {
        id: organizationId,
        name: 'Acme',
        slug: `acme-${organizationId.slice(-12)}`,
        timezone: 'UTC',
        workingDays: 31,
      },
    });
    const projectId = newId();
    await prisma.project.create({
      data: { id: projectId, organizationId, name: 'TKT', key: 'TKT', defaultSprintDays: 14 },
    });
    project = { organizationId, projectId };
  });

  afterAll(async () => {
    await app.close();
  });

  const aLabel = async (name: string, existingCount: number) => {
    const label = Label.create({ id: newId(), ...project, name, existingCount });
    await labels.add(label);
    return label;
  };

  it('reads the epic with its id, number and title', async () => {
    const epic = anIssue({
      id: newId(),
      ...project,
      number: 2,
      rank: 'i00002',
      reporterId: userId,
      type: IssueTypes.Epic,
      title: 'Онбординг',
    });
    await issues.add(epic);
    const issue = anIssue({
      id: newId(),
      ...project,
      number: 3,
      rank: 'i00003',
      reporterId: userId,
      epicId: epic.id,
      assigneeId: userId,
    });
    await issues.add(issue);

    const view = await query.find(project.projectId, new IssueRefByNumber(3));

    expect(view?.epic).toEqual({ id: epic.id, number: 2, title: 'Онбординг' });
    expect(view?.assigneeId).toBe(userId);
    expect(view?.reporterId).toBe(userId);
    expect(view?.createdAt).toBeInstanceOf(Date);
  });

  it('reads the labels of an issue ordered by name', async () => {
    const urgent = await aLabel('срочно', 0);
    const backend = await aLabel('Backend', 1);
    const issue = anIssue({
      id: newId(),
      ...project,
      number: 4,
      rank: 'i00004',
      reporterId: userId,
      labelIds: [urgent.id, backend.id],
    });
    await issues.add(issue);

    const view = await query.find(project.projectId, new IssueRefById(issue.id));

    expect(view?.labels).toEqual([
      { id: backend.id, name: 'Backend', color: backend.color },
      { id: urgent.id, name: 'срочно', color: urgent.color },
    ]);
  });

  it('finds no issue of another project', async () => {
    const issue = anIssue({
      id: newId(),
      ...project,
      number: 5,
      rank: 'i00005',
      reporterId: userId,
    });
    await issues.add(issue);

    expect(await query.find(newId(), new IssueRefById(issue.id))).toBeNull();
    expect(await query.find(project.projectId, new IssueRefByNumber(999))).toBeNull();
  });

  it('gives the name and avatar of users and skips deleted ones', async () => {
    const deletedId = newId();
    await prisma.user.create({
      data: {
        id: deletedId,
        name: 'gone',
        email: `gone-${deletedId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
        deletedAt: new Date(),
      },
    });
    const directory = new AuthIssueUserDirectory(prisma);

    const found = await directory.findByIds([userId, deletedId]);

    expect(found).toEqual([{ userId, name: 'Анна', avatarUrl: 'https://example.com/anna.webp' }]);
  });
});
