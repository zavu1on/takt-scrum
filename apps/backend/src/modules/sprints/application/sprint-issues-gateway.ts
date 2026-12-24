import { Injectable } from '@nestjs/common';
import type { ProgressIssue } from '../domain/sprint-progress.js';

/** An issue of a sprint as the start and the completion need it. */
export interface SprintIssueView {
  issueId: string;
  storyPoints: number | null;
  /** The issue has the status done. */
  done: boolean;
}

/** An issue as the scope log names it. */
export interface SprintIssueRef {
  id: string;
  number: number;
  title: string;
  deleted: boolean;
}

/** What the sprints context needs from the issues context. */
export interface SprintIssuesSource {
  /** Waits in the queue of the backlog of the project until the end of the transaction. */
  lockBacklog(projectId: string): Promise<void>;
  /** @returns the issues of the sprint that are not deleted, in rank order */
  listIssues(projectId: string, sprintId: string): Promise<SprintIssueView[]>;
  /** Puts the issues, in their order, at the top of the sprint; `null` is the backlog. */
  carryOver(projectId: string, issueIds: readonly string[], sprintId: string | null): Promise<void>;
  /** @returns the issues of the sprint that are not deleted; reads without locks */
  progressIssues(projectId: string, sprintId: string): Promise<ProgressIssue[]>;
  /** @returns the issues of the project with the ids, deleted ones too, with their current title */
  issueRefs(projectId: string, issueIds: readonly string[]): Promise<SprintIssueRef[]>;
}

/**
 * The only way for the sprints context to reach its issues. The issues context binds the source in
 * `onModuleInit`, because it imports the sprints module and a reverse import would be a cycle.
 */
@Injectable()
export class SprintIssuesGateway implements SprintIssuesSource {
  private source: SprintIssuesSource | null = null;

  bind(source: SprintIssuesSource): void {
    this.source = source;
  }

  async lockBacklog(projectId: string): Promise<void> {
    await this.bound().lockBacklog(projectId);
  }

  async listIssues(projectId: string, sprintId: string): Promise<SprintIssueView[]> {
    return this.bound().listIssues(projectId, sprintId);
  }

  async carryOver(
    projectId: string,
    issueIds: readonly string[],
    sprintId: string | null,
  ): Promise<void> {
    await this.bound().carryOver(projectId, issueIds, sprintId);
  }

  async progressIssues(projectId: string, sprintId: string): Promise<ProgressIssue[]> {
    return this.bound().progressIssues(projectId, sprintId);
  }

  async issueRefs(projectId: string, issueIds: readonly string[]): Promise<SprintIssueRef[]> {
    return this.bound().issueRefs(projectId, issueIds);
  }

  private bound(): SprintIssuesSource {
    if (this.source === null) {
      throw new Error('No sprint issues source is bound');
    }
    return this.source;
  }
}
