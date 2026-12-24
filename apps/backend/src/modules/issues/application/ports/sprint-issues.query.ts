/** An issue of a sprint as the progress of the sprint needs it. */
export interface SprintProgressView {
  storyPoints: number | null;
  done: boolean;
}

/** An issue as the scope log names it. */
export interface SprintIssueRefView {
  id: string;
  number: number;
  title: string;
  deleted: boolean;
}

/** Read model of issues for the page of a sprint. Takes no locks. */
export abstract class SprintIssuesQuery {
  /** @returns the issues that are in the sprint now and are not deleted, in no particular order */
  abstract progressIssues(projectId: string, sprintId: string): Promise<SprintProgressView[]>;

  /** @returns the issues of the project with the ids, deleted ones too, in no particular order */
  abstract issueRefs(projectId: string, issueIds: readonly string[]): Promise<SprintIssueRefView[]>;
}
