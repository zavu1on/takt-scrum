import { IssueRefById, IssueRefByNumber } from '../domain/issue-ref.js';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaUnitOfWork } from '../../../prisma/prisma-unit-of-work.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { IssuePriorities, IssueTypes } from '../domain/issue-enums.js';
import { IssueLabels } from '../domain/issue-labels.js';
import type { Issue } from '../domain/issue.js';
import { StoryPoints } from '../domain/story-points.js';
import { BlockReason } from '../domain/block-reason.js';
import { IssueBlocker } from '../domain/issue-blocker.js';
import { anIssue } from '../testing/issue.factory.js';
import { PrismaIssueRepository } from './prisma-issue.repository.js';

describe('PrismaIssueRepository', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let issues: PrismaIssueRepository;
  let unitOfWork: PrismaUnitOfWork;
  let userId: string;

  const aUser = async () => {
    const id = newId();
    await prisma.user.create({
      data: {
        id,
        name: 'user',
        email: `user-${id}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
    return id;
  };

  const aProject = async (key: string, organizationId?: string) => {
    let orgId = organizationId;
    if (orgId === undefined) {
      orgId = newId();
      await prisma.organization.create({
        data: {
          id: orgId,
          name: 'Acme',
          slug: `acme-${orgId.slice(-12)}`,
          timezone: 'UTC',
          workingDays: 31,
        },
      });
    }
    const projectId = newId();
    await prisma.project.create({
      data: { id: projectId, organizationId: orgId, name: key, key, defaultSprintDays: 14 },
    });
    return { organizationId: orgId, projectId };
  };

  const aLabel = async (project: { organizationId: string; projectId: string }, name: string) => {
    const id = newId();
    await prisma.label.create({
      data: {
        id,
        organizationId: project.organizationId,
        projectId: project.projectId,
        name,
        nameKey: name.toLowerCase(),
        color: 'violet',
      },
    });
    return id;
  };

  const store = async (
    project: { organizationId: string; projectId: string },
    options: Parameters<typeof anIssue>[0] = {},
  ) => {
    const issue = anIssue({
      id: newId(),
      organizationId: project.organizationId,
      projectId: project.projectId,
      number: options.number ?? 1,
      rank: `i0000${options.number ?? 1}`,
      reporterId: userId,
      ...options,
    });
    await issues.add(issue);
    return issue;
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    issues = new PrismaIssueRepository(prisma);
    unitOfWork = new PrismaUnitOfWork(prisma);
    userId = await aUser();
  });

  afterAll(async () => {
    await app.close();
  });

  it('saves and reads description, criteria, assignee, epic and labels', async () => {
    const project = await aProject('TKT');
    const assigneeId = await aUser();
    const labelId = await aLabel(project, 'Backend');
    const epic = await store(project, { number: 1, type: IssueTypes.Epic });
    const doc = { type: 'doc', content: [{ type: 'paragraph' }] };

    const issue = await store(project, {
      number: 2,
      description: doc,
      acceptanceCriteria: [{ text: 'Works', done: true }],
      assigneeId,
      epicId: epic.id,
      labelIds: [labelId],
    });

    const found = await unitOfWork.run(() =>
      issues.findByRefForUpdate(project.projectId, new IssueRefById(issue.id)),
    );
    expect(found?.description?.doc).toEqual(doc);
    expect(found?.acceptanceCriteria.items).toEqual([{ text: 'Works', done: true }]);
    expect(found?.assigneeId).toBe(assigneeId);
    expect(found?.epicId).toBe(epic.id);
    expect(found?.labelIds.ids).toEqual([labelId]);
  });

  it('finds an issue by key number and by UUID', async () => {
    const project = await aProject('TKT');
    const issue = await store(project, { number: 7 });

    const byNumber = await unitOfWork.run(() =>
      issues.findByRefForUpdate(project.projectId, new IssueRefByNumber(7)),
    );
    const byId = await unitOfWork.run(() =>
      issues.findByRefForUpdate(project.projectId, new IssueRefById(issue.id)),
    );

    expect(byNumber?.id).toBe(issue.id);
    expect(byId?.id).toBe(issue.id);
  });

  it('does not find an issue of another project', async () => {
    const tkt = await aProject('TKT');
    const web = await aProject('WEB', tkt.organizationId);
    const issue = await store(tkt, { number: 1 });

    const byNumber = await unitOfWork.run(() =>
      issues.findByRefForUpdate(web.projectId, new IssueRefByNumber(1)),
    );
    const byId = await unitOfWork.run(() =>
      issues.findByRefForUpdate(web.projectId, new IssueRefById(issue.id)),
    );
    const epic = await unitOfWork.run(() => issues.findEpicForShare(web.projectId, issue.id));

    expect(byNumber).toBeNull();
    expect(byId).toBeNull();
    expect(epic).toBeNull();
  });

  it('finds the type of an epic in its project', async () => {
    const project = await aProject('TKT');
    const epic = await store(project, { number: 1, type: IssueTypes.Epic });

    const found = await unitOfWork.run(() => issues.findEpicForShare(project.projectId, epic.id));

    expect(found).toEqual({ id: epic.id, type: IssueTypes.Epic });
  });

  it('knows whether an epic has child issues', async () => {
    const project = await aProject('TKT');
    const withChild = await store(project, { number: 1, type: IssueTypes.Epic });
    const alone = await store(project, { number: 2, type: IssueTypes.Epic });
    await store(project, { number: 3, epicId: withChild.id });

    expect(await issues.hasChildren(withChild.id)).toBe(true);
    expect(await issues.hasChildren(alone.id)).toBe(false);
  });

  it('writes only the fields that changed and replaces the labels', async () => {
    const project = await aProject('TKT');
    const first = await aLabel(project, 'Backend');
    const second = await aLabel(project, 'Срочно');
    const stored = await store(project, { number: 1, labelIds: [first] });

    await unitOfWork.run(async () => {
      const issue = await issues.findByRefForUpdate(project.projectId, new IssueRefById(stored.id));
      // Another write to the row after the read; it goes through the same transaction.
      await prisma.db.issue.update({ where: { id: stored.id }, data: { priority: 'high' } });
      issue!.apply(
        { storyPoints: StoryPoints.of(5), labels: IssueLabels.of([second]) },
        { hasChildren: false },
      );
      await issues.save(issue!);
    });

    const row = await prisma.issue.findUniqueOrThrow({
      where: { id: stored.id },
      include: { labels: true },
    });
    expect(row.storyPoints).toBe(5);
    expect(row.priority).toBe('high');
    expect(row.labels.map((label) => label.labelId)).toEqual([second]);
  });

  it('keeps both fields when two parallel units of work change priority and estimate', async () => {
    const project = await aProject('TKT');
    const stored = await store(project, { number: 1 });
    const change = (apply: (issue: Issue) => void, pauseMs: number) =>
      unitOfWork.run(async () => {
        const issue = await issues.findByRefForUpdate(
          project.projectId,
          new IssueRefById(stored.id),
        );
        // The pause keeps the first transaction open, so the second one has to wait for the lock.
        await new Promise((resolve) => setTimeout(resolve, pauseMs));
        apply(issue!);
        await issues.save(issue!);
      });

    await Promise.all([
      change(
        (issue) => issue.apply({ priority: IssuePriorities.High }, { hasChildren: false }),
        200,
      ),
      change((issue) => issue.apply({ storyPoints: StoryPoints.of(8) }, { hasChildren: false }), 0),
    ]);

    const row = await prisma.issue.findUniqueOrThrow({ where: { id: stored.id } });
    expect(row.priority).toBe('high');
    expect(row.storyPoints).toBe(8);
  });

  it('clears the assignee only in the given organization and project', async () => {
    const leaver = await aUser();
    const tkt = await aProject('TKT');
    const web = await aProject('WEB', tkt.organizationId);
    const other = await aProject('TKT');
    const inTkt = await store(tkt, { number: 1, assigneeId: leaver });
    const inWeb = await store(web, { number: 1, assigneeId: leaver });
    const inOther = await store(other, { number: 1, assigneeId: leaver });

    await issues.releaseAssignees(tkt.organizationId, tkt.projectId, [leaver]);

    const assignee = async (id: string) =>
      (await prisma.issue.findUniqueOrThrow({ where: { id } })).assigneeId;
    expect(await assignee(inTkt.id)).toBeNull();
    expect(await assignee(inWeb.id)).toBe(leaver);
    expect(await assignee(inOther.id)).toBe(leaver);

    await issues.releaseAssignees(tkt.organizationId, null, [leaver]);

    expect(await assignee(inWeb.id)).toBeNull();
    expect(await assignee(inOther.id)).toBe(leaver);
  });

  describe('blocking and deletion columns', () => {
    it('saves and reads back a blocker with a blocking issue', async () => {
      const project = await aProject('TKT');
      const blocking = await store(project, { number: 1 });
      const stored = await store(project, { number: 2 });
      const loaded = (await issues.findInProject(project.projectId, stored.id))!;

      loaded.block(IssueBlocker.of(BlockReason.of('Ждём API'), blocking.id));
      await issues.save(loaded);

      const row = await prisma.issue.findUniqueOrThrow({ where: { id: stored.id } });
      expect(row).toMatchObject({
        isBlocked: true,
        blockedReason: 'Ждём API',
        blockedByIssueId: blocking.id,
      });
      const again = (await issues.findInProject(project.projectId, stored.id))!;
      expect(again.blocker?.reason.value).toBe('Ждём API');
      expect(again.blocker?.blockingIssueId).toBe(blocking.id);
    });

    it('clears the columns when the issue is unblocked', async () => {
      const project = await aProject('TKT');
      const stored = await store(project, {
        number: 1,
        blocker: { reason: 'Ждём', blockingIssueId: null },
      });
      const loaded = (await issues.findInProject(project.projectId, stored.id))!;
      expect(loaded.blocker?.reason.value).toBe('Ждём');

      loaded.unblock();
      await issues.save(loaded);

      const row = await prisma.issue.findUniqueOrThrow({ where: { id: stored.id } });
      expect(row).toMatchObject({ isBlocked: false, blockedReason: null, blockedByIssueId: null });
    });

    it('saves the time of the deletion', async () => {
      const project = await aProject('TKT');
      const stored = await store(project, { number: 1 });
      const loaded = (await issues.findInProject(project.projectId, stored.id))!;

      loaded.delete(new Date('2026-12-15T10:00:00Z'));
      await issues.save(loaded);

      const row = await prisma.issue.findUniqueOrThrow({ where: { id: stored.id } });
      expect(row.deletedAt).toEqual(new Date('2026-12-15T10:00:00Z'));
    });

    it('refuses a row that is blocked without a reason', async () => {
      const project = await aProject('TKT');
      const stored = await store(project, { number: 1 });

      await expect(
        prisma.issue.update({ where: { id: stored.id }, data: { isBlocked: true } }),
      ).rejects.toThrow(/issues_blocked_check/);
    });

    it('refuses a row that has a reason but is not blocked', async () => {
      const project = await aProject('TKT');
      const stored = await store(project, { number: 1 });

      await expect(
        prisma.issue.update({ where: { id: stored.id }, data: { blockedReason: 'Ждём' } }),
      ).rejects.toThrow(/issues_blocked_check/);
    });
  });
});
