import { IssueRefById, IssueRefByNumber } from '../domain/issue-ref.js';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaUnitOfWork } from '../../../prisma/prisma-unit-of-work.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { IssuePriorities, IssueStatuses, IssueTypes } from '../domain/issue-enums.js';
import { BacklogRank } from '../domain/backlog-rank.js';
import { IssueLabels } from '../domain/issue-labels.js';
import type { Issue } from '../domain/issue.js';
import { StoryPoints } from '../domain/story-points.js';
import { BlockReason } from '../domain/block-reason.js';
import { IssueBlocker } from '../domain/issue-blocker.js';
import { CarryOverIssuesUseCase } from '../application/use-cases/carry-over-issues.use-case.js';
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
        { hasChildren: false, now: new Date() },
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
        (issue) =>
          issue.apply({ priority: IssuePriorities.High }, { hasChildren: false, now: new Date() }),
        200,
      ),
      change(
        (issue) =>
          issue.apply({ storyPoints: StoryPoints.of(8) }, { hasChildren: false, now: new Date() }),
        0,
      ),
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

  describe('sprint of an issue', () => {
    const aSprint = async (project: { organizationId: string; projectId: string }, number = 1) => {
      const id = newId();
      await prisma.sprint.create({
        data: {
          id,
          organizationId: project.organizationId,
          projectId: project.projectId,
          number,
          name: `Sprint ${number}`,
          startDate: new Date('2026-12-21'),
          endDate: new Date('2026-12-28'),
        },
      });
      return id;
    };

    const putInSprint = (issueId: string, sprintId: string) =>
      prisma.issue.update({ where: { id: issueId }, data: { sprintId } });

    it('reads the sprint of an issue and leaves the backlog issue without one', async () => {
      const project = await aProject('TKT');
      const sprintId = await aSprint(project);
      const inSprint = await store(project, { number: 1 });
      const inBacklog = await store(project, { number: 2 });
      await putInSprint(inSprint.id, sprintId);

      expect((await issues.findInProject(project.projectId, inSprint.id))?.sprintId).toBe(sprintId);
      expect((await issues.findInProject(project.projectId, inBacklog.id))?.sprintId).toBeNull();
    });

    it('saves the sprint and the rank of the moved issue only', async () => {
      const project = await aProject('TKT');
      const sprintId = await aSprint(project);
      const sprintIssue = await store(project, { number: 4 });
      await putInSprint(sprintIssue.id, sprintId);
      const first = await store(project, { number: 1 });
      const second = await store(project, { number: 2 });
      const third = await store(project, { number: 3 });
      const moved = (await issues.findInProject(project.projectId, second.id))!;

      moved.placeIn(sprintId, BacklogRank.between(sprintIssue.rank, null));
      await issues.updatePlacement(moved);

      const rows = await prisma.issue.findMany({ where: { projectId: project.projectId } });
      const byId = new Map(rows.map((row) => [row.id, row]));
      expect(byId.get(second.id)).toMatchObject({
        sprintId,
        backlogRank: moved.rank.toString(),
      });
      expect(byId.get(first.id)).toMatchObject({
        sprintId: null,
        backlogRank: first.rank.toString(),
      });
      expect(byId.get(third.id)).toMatchObject({
        sprintId: null,
        backlogRank: third.rank.toString(),
      });
      expect(byId.get(sprintIssue.id)).toMatchObject({
        sprintId,
        backlogRank: sprintIssue.rank.toString(),
      });
    });

    it('does not overwrite the sprint when a stale issue is saved', async () => {
      const project = await aProject('TKT');
      const sprintId = await aSprint(project);
      const stored = await store(project, { number: 1 });
      const stale = (await issues.findInProject(project.projectId, stored.id))!;
      await putInSprint(stored.id, sprintId);

      stale.apply({ priority: IssuePriorities.High }, { hasChildren: false, now: new Date() });
      await issues.save(stale);

      const row = await prisma.issue.findUniqueOrThrow({ where: { id: stored.id } });
      expect(row.priority).toBe('high');
      expect(row.sprintId).toBe(sprintId);
    });

    it('tells the sprint of each released assignment', async () => {
      const project = await aProject('TKT');
      const sprintId = await aSprint(project);
      const leaver = await aUser();
      const inSprint = await store(project, { number: 1, assigneeId: leaver });
      const inBacklog = await store(project, { number: 2, assigneeId: leaver });
      await putInSprint(inSprint.id, sprintId);

      const released = await issues.releaseAssignees(project.organizationId, null, [leaver]);

      expect(released.map(({ issueId, sprintId: from }) => ({ issueId, from }))).toEqual([
        { issueId: inSprint.id, from: sprintId },
        { issueId: inBacklog.id, from: null },
      ]);
    });

    describe('listSprintIssues', () => {
      it('lists the issues of the sprint in rank order with their estimates and done flags', async () => {
        const project = await aProject('TKT');
        const sprintId = await aSprint(project);
        const third = await store(project, { number: 3, storyPoints: 8 });
        const first = await store(project, { number: 1, storyPoints: 5 });
        const second = await store(project, { number: 2 });
        await store(project, { number: 4 });
        for (const issue of [first, second, third]) await putInSprint(issue.id, sprintId);
        await prisma.issue.update({
          where: { id: second.id },
          data: { status: 'done', completedAt: new Date() },
        });

        const listed = await issues.listSprintIssues(project.projectId, sprintId);

        expect(listed).toEqual([
          { issueId: first.id, storyPoints: 5, done: false },
          { issueId: second.id, storyPoints: null, done: true },
          { issueId: third.id, storyPoints: 8, done: false },
        ]);
      });

      it('skips a deleted issue', async () => {
        const project = await aProject('TKT');
        const sprintId = await aSprint(project);
        const kept = await store(project, { number: 1, storyPoints: 3 });
        const deleted = await store(project, { number: 2, storyPoints: 5 });
        await putInSprint(kept.id, sprintId);
        await putInSprint(deleted.id, sprintId);
        await prisma.issue.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });

        const listed = await issues.listSprintIssues(project.projectId, sprintId);

        expect(listed).toEqual([{ issueId: kept.id, storyPoints: 3, done: false }]);
      });

      it('skips issues of another sprint and of another project', async () => {
        const project = await aProject('TKT');
        const web = await aProject('WEB', project.organizationId);
        const sprintId = await aSprint(project);
        const otherSprintId = await aSprint(project, 2);
        const webSprintId = await aSprint(web);
        const mine = await store(project, { number: 1 });
        const inOther = await store(project, { number: 2 });
        const inWeb = await store(web, { number: 1 });
        await putInSprint(mine.id, sprintId);
        await putInSprint(inOther.id, otherSprintId);
        await putInSprint(inWeb.id, webSprintId);

        expect(await issues.listSprintIssues(project.projectId, sprintId)).toEqual([
          { issueId: mine.id, storyPoints: null, done: false },
        ]);
        expect(await issues.listSprintIssues(project.projectId, webSprintId)).toEqual([]);
      });
    });

    it('refuses a sprint of another project', async () => {
      const tkt = await aProject('TKT');
      const web = await aProject('WEB', tkt.organizationId);
      const webSprintId = await aSprint(web);
      const stored = await store(tkt, { number: 1 });

      await expect(putInSprint(stored.id, webSprintId)).rejects.toMatchObject({ code: 'P2003' });
    });
  });

  describe('top of the backlog', () => {
    it('reads the least rank of the project by character code, also of a deleted issue', async () => {
      const project = await aProject('TKT');
      const other = await aProject('WEB', project.organizationId);
      await store(project, { number: 1, rank: 'a0' });
      const deleted = await store(project, { number: 2, rank: '9z' });
      await store(other, { number: 1, rank: '1' });
      await prisma.issue.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });

      const first = await issues.firstBacklogRank(project.projectId);

      expect(first?.toString()).toBe('9z');
    });

    it('reads no least rank when the project has no issues', async () => {
      const project = await aProject('TKT');

      expect(await issues.firstBacklogRank(project.projectId)).toBeNull();
    });

    it('keeps the ranks of the project unique after the issues are carried over', async () => {
      const project = await aProject('TKT');
      const deleted = await store(project, { number: 1, rank: 'a' });
      await prisma.issue.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
      const kept = await store(project, { number: 2, rank: 'b' });
      const second = await store(project, { number: 3, rank: 'c' });
      const third = await store(project, { number: 4, rank: 'd' });
      const carryOver = new CarryOverIssuesUseCase(issues, unitOfWork);

      await carryOver.execute({
        projectId: project.projectId,
        issueIds: [second.id, third.id],
        sprintId: null,
      });

      const rows = await prisma.issue.findMany({ where: { projectId: project.projectId } });
      const ordered = rows.toSorted((a, b) => (a.backlogRank < b.backlogRank ? -1 : 1));
      expect(ordered.map((row) => row.id)).toEqual([second.id, third.id, deleted.id, kept.id]);
      expect(new Set(rows.map((row) => row.backlogRank)).size).toBe(4);
    });
  });

  describe('completion time', () => {
    const COMPLETED = new Date('2026-03-02T10:00:00.000Z');
    const find = (project: { projectId: string }, id: string) =>
      unitOfWork.run(() => issues.findByRefForUpdate(project.projectId, new IssueRefById(id)));

    it('saves and reads the completion time of a done issue', async () => {
      const project = await aProject('TKT');
      const issue = await store(project, {
        number: 1,
        status: IssueStatuses.Done,
        completedAt: COMPLETED,
      });

      const found = await find(project, issue.id);
      expect(found?.completedAt).toEqual(COMPLETED);
      const row = await prisma.issue.findUniqueOrThrow({ where: { id: issue.id } });
      expect(row.completedAt).toEqual(COMPLETED);
    });

    it('saves the completion time set by a change to done and clears it on leaving done', async () => {
      const project = await aProject('TKT');
      const stored = await store(project, { number: 1, status: IssueStatuses.Review });

      const issue = await find(project, stored.id);
      issue!.apply({ status: IssueStatuses.Done }, { hasChildren: false, now: COMPLETED });
      await issues.save(issue!);
      expect((await find(project, stored.id))?.completedAt).toEqual(COMPLETED);

      const done = await find(project, stored.id);
      done!.apply({ status: IssueStatuses.InProgress }, { hasChildren: false, now: new Date() });
      await issues.save(done!);
      expect((await find(project, stored.id))?.completedAt).toBeNull();
      const row = await prisma.issue.findUniqueOrThrow({ where: { id: stored.id } });
      expect(row.completedAt).toBeNull();
    });

    it('refuses a done row without a completion time written directly', async () => {
      const project = await aProject('TKT');
      const stored = await store(project, { number: 1, status: IssueStatuses.Todo });

      await expect(
        prisma.issue.update({ where: { id: stored.id }, data: { status: 'done' } }),
      ).rejects.toThrow(/issues_completed_at_matches_status|check constraint/i);
    });

    it('refuses a completion time on a row that is not done', async () => {
      const project = await aProject('TKT');
      const stored = await store(project, { number: 1, status: IssueStatuses.Todo });

      await expect(
        prisma.issue.update({ where: { id: stored.id }, data: { completedAt: COMPLETED } }),
      ).rejects.toThrow(/issues_completed_at_matches_status|check constraint/i);
    });
  });
});
