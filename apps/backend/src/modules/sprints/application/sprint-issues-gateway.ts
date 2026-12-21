import { Injectable } from '@nestjs/common';

/** An issue of a sprint as the start needs it. */
export interface SprintIssueView {
  issueId: string;
  storyPoints: number | null;
}

/** What the sprints context needs from the issues context to start a sprint. */
export interface SprintIssuesSource {
  /** Waits in the queue of the backlog of the project until the end of the transaction. */
  lockBacklog(projectId: string): Promise<void>;
  /** @returns the issues of the sprint that are not deleted, in rank order */
  listIssues(projectId: string, sprintId: string): Promise<SprintIssueView[]>;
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

  private bound(): SprintIssuesSource {
    if (this.source === null) {
      throw new Error('No sprint issues source is bound');
    }
    return this.source;
  }
}
