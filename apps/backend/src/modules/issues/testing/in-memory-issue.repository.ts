import { IssueStatuses } from '../domain/issue-enums.js';
import {
  IssueRepository,
  type ClearedBlockingLink,
  type EpicSummary,
  type IssueNumberAndTitle,
  type ReleasedAssignment,
} from '../application/ports/issue.repository.js';
import type { BacklogRank } from '../domain/backlog-rank.js';
import { BlockReason } from '../domain/block-reason.js';
import { IssueBlocker } from '../domain/issue-blocker.js';
import type { IssueRef } from '../domain/issue-ref.js';
import type { EpicRef, Issue } from '../domain/issue.js';

/** Fake of the repository port for unit tests. */
export class InMemoryIssueRepository extends IssueRepository {
  private readonly stored: Issue[] = [];

  add(issue: Issue): Promise<void> {
    this.stored.push(issue);
    return Promise.resolve();
  }

  lastBacklogRank(projectId: string): Promise<BacklogRank | null> {
    const ranks = this.allInProject(projectId).map((issue) => issue.rank);
    ranks.sort((a, b) => a.compareTo(b));
    return Promise.resolve(ranks.at(-1) ?? null);
  }

  firstBacklogRank(projectId: string): Promise<BacklogRank | null> {
    return Promise.resolve(this.allInProject(projectId)[0]?.rank ?? null);
  }

  lockBacklog(): Promise<void> {
    return Promise.resolve();
  }

  findInProject(projectId: string, issueId: string): Promise<Issue | null> {
    const issue = this.live().find((i) => i.projectId === projectId && i.id === issueId);
    return Promise.resolve(issue ?? null);
  }

  nextBacklogRank(
    projectId: string,
    after: BacklogRank | null,
    excludingIssueId: string,
  ): Promise<BacklogRank | null> {
    const next = this.allInProject(projectId).find(
      (issue) =>
        issue.id !== excludingIssueId && (after === null || issue.rank.compareTo(after) > 0),
    );
    return Promise.resolve(next?.rank ?? null);
  }

  /** Issues are stored by reference, so the moved issue is already saved. */
  updatePlacement(): Promise<void> {
    return Promise.resolve();
  }

  findByRefForUpdate(projectId: string, ref: IssueRef): Promise<Issue | null> {
    const issue = this.live().find(
      (i) =>
        i.projectId === projectId &&
        ref.match({ byId: (id) => i.id === id, byNumber: (number) => i.number === number }),
    );
    return Promise.resolve(issue ?? null);
  }

  findRefs(organizationId: string, ids: readonly string[]): Promise<IssueNumberAndTitle[]> {
    const issues = this.live().filter(
      (i) => i.organizationId === organizationId && ids.includes(i.id),
    );
    return Promise.resolve(
      issues.map((i) => ({ id: i.id, number: i.number, title: i.title.value })),
    );
  }

  async findIdByRef(projectId: string, ref: IssueRef): Promise<string | null> {
    return (await this.findByRefForUpdate(projectId, ref))?.id ?? null;
  }

  findEpicForShare(projectId: string, epicId: string): Promise<EpicRef | null> {
    const issue = this.live().find((i) => i.projectId === projectId && i.id === epicId);
    return Promise.resolve(issue ? { id: issue.id, type: issue.type } : null);
  }

  findAssigneeForShare(
    projectId: string,
    issueId: string,
  ): Promise<{ assigneeId: string | null } | null> {
    const issue = this.live().find((i) => i.projectId === projectId && i.id === issueId);
    return Promise.resolve(issue ? { assigneeId: issue.assigneeId } : null);
  }

  findBlockingIssueForShare(projectId: string, issueId: string): Promise<EpicSummary | null> {
    const issue = this.live().find((i) => i.projectId === projectId && i.id === issueId);
    return Promise.resolve(
      issue ? { id: issue.id, number: issue.number, title: issue.title.value } : null,
    );
  }

  findEpicSummaries(projectId: string, ids: readonly string[]): Promise<EpicSummary[]> {
    return Promise.resolve(
      this.stored
        .filter((i) => i.projectId === projectId && ids.includes(i.id))
        .map((i) => ({ id: i.id, number: i.number, title: i.title.value })),
    );
  }

  hasChildren(issueId: string): Promise<boolean> {
    return Promise.resolve(this.live().some((issue) => issue.epicId === issueId));
  }

  listSprintIssues(
    projectId: string,
    sprintId: string,
  ): Promise<{ issueId: string; storyPoints: number | null; done: boolean }[]> {
    return Promise.resolve(
      this.inProject(projectId)
        .filter((issue) => issue.sprintId === sprintId)
        .map((issue) => ({
          issueId: issue.id,
          storyPoints: issue.storyPoints?.value ?? null,
          done: issue.status === IssueStatuses.Done,
        })),
    );
  }

  detachChildren(epicId: string): Promise<string[]> {
    const children = this.live().filter((issue) => issue.epicId === epicId);
    for (const child of children)
      child.apply({ epic: null }, { hasChildren: false, now: new Date() });
    return Promise.resolve(children.map((child) => child.id).toSorted());
  }

  clearBlockingLinks(issueId: string): Promise<ClearedBlockingLink[]> {
    const cleared: ClearedBlockingLink[] = [];
    for (const issue of this.live()) {
      if (issue.blocker?.blockingIssueId !== issueId) continue;
      const reason = issue.blocker.reason.value;
      issue.block(IssueBlocker.of(BlockReason.restore(reason), null));
      cleared.push({ issueId: issue.id, reason });
    }
    return Promise.resolve(cleared.toSorted((a, b) => (a.issueId < b.issueId ? -1 : 1)));
  }

  /** Issues are stored by reference, so the changed issue is already saved. */
  save(): Promise<void> {
    return Promise.resolve();
  }

  releaseAssignees(
    organizationId: string,
    projectId: string | null,
    userIds: readonly string[],
  ): Promise<ReleasedAssignment[]> {
    const released: ReleasedAssignment[] = [];
    for (const issue of this.live()) {
      const inScope =
        issue.organizationId === organizationId &&
        (projectId === null || issue.projectId === projectId);
      if (inScope && issue.assigneeId !== null && userIds.includes(issue.assigneeId)) {
        released.push({
          issueId: issue.id,
          projectId: issue.projectId,
          assigneeId: issue.assigneeId,
          sprintId: issue.sprintId,
        });
        issue.apply({ assigneeId: null }, { hasChildren: false, now: new Date() });
      }
    }
    return Promise.resolve(released.toSorted((a, b) => (a.issueId < b.issueId ? -1 : 1)));
  }

  /** Issues of the project that are not deleted, in rank order, then number order. */
  inProject(projectId: string): Issue[] {
    return this.allInProject(projectId).filter((issue) => issue.deletedAt === null);
  }

  /** Issues of the project with the deleted ones: their ranks and numbers stay taken. */
  private allInProject(projectId: string): Issue[] {
    return this.stored
      .filter((issue) => issue.projectId === projectId)
      .toSorted((a, b) => a.rank.compareTo(b.rank) || a.number - b.number);
  }

  private live(): Issue[] {
    return this.stored.filter((issue) => issue.deletedAt === null);
  }
}
