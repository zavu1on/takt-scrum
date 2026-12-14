import {
  IssueRepository,
  type EpicSummary,
  type ReleasedAssignment,
} from '../application/ports/issue.repository.js';
import type { BacklogRank } from '../domain/backlog-rank.js';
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
    const ranks = this.inProject(projectId).map((issue) => issue.rank);
    ranks.sort((a, b) => a.compareTo(b));
    return Promise.resolve(ranks.at(-1) ?? null);
  }

  lockBacklog(): Promise<void> {
    return Promise.resolve();
  }

  findInProject(projectId: string, issueId: string): Promise<Issue | null> {
    const issue = this.stored.find((i) => i.projectId === projectId && i.id === issueId);
    return Promise.resolve(issue ?? null);
  }

  nextBacklogRank(
    projectId: string,
    after: BacklogRank | null,
    excludingIssueId: string,
  ): Promise<BacklogRank | null> {
    const next = this.inProject(projectId).find(
      (issue) =>
        issue.id !== excludingIssueId && (after === null || issue.rank.compareTo(after) > 0),
    );
    return Promise.resolve(next?.rank ?? null);
  }

  /** Issues are stored by reference, so the moved issue is already saved. */
  updateRank(): Promise<void> {
    return Promise.resolve();
  }

  findByRefForUpdate(projectId: string, ref: IssueRef): Promise<Issue | null> {
    const issue = this.stored.find(
      (i) =>
        i.projectId === projectId &&
        ref.match({ byId: (id) => i.id === id, byNumber: (number) => i.number === number }),
    );
    return Promise.resolve(issue ?? null);
  }

  async findIdByRef(projectId: string, ref: IssueRef): Promise<string | null> {
    return (await this.findByRefForUpdate(projectId, ref))?.id ?? null;
  }

  findEpicForShare(projectId: string, epicId: string): Promise<EpicRef | null> {
    const issue = this.stored.find((i) => i.projectId === projectId && i.id === epicId);
    return Promise.resolve(issue ? { id: issue.id, type: issue.type } : null);
  }

  findEpicSummaries(projectId: string, ids: readonly string[]): Promise<EpicSummary[]> {
    return Promise.resolve(
      this.stored
        .filter((i) => i.projectId === projectId && ids.includes(i.id))
        .map((i) => ({ id: i.id, number: i.number, title: i.title.value })),
    );
  }

  hasChildren(issueId: string): Promise<boolean> {
    return Promise.resolve(this.stored.some((issue) => issue.epicId === issueId));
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
    for (const issue of this.stored) {
      const inScope =
        issue.organizationId === organizationId &&
        (projectId === null || issue.projectId === projectId);
      if (inScope && issue.assigneeId !== null && userIds.includes(issue.assigneeId)) {
        released.push({
          issueId: issue.id,
          projectId: issue.projectId,
          assigneeId: issue.assigneeId,
        });
        issue.apply({ assigneeId: null }, { hasChildren: false });
      }
    }
    return Promise.resolve(released.toSorted((a, b) => (a.issueId < b.issueId ? -1 : 1)));
  }

  /** Issues of the project in rank order, then number order. */
  inProject(projectId: string): Issue[] {
    return this.stored
      .filter((issue) => issue.projectId === projectId)
      .toSorted((a, b) => a.rank.compareTo(b.rank) || a.number - b.number);
  }
}
