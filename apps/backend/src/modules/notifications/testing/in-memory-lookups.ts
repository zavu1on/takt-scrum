import { type IssueRef, IssueRefs } from '../application/ports/issue-refs.js';
import {
  type NotificationUser,
  NotificationUsers,
} from '../application/ports/notification-users.js';
import { type SprintRef, SprintRefs } from '../application/ports/sprint-refs.js';
import { type VisibleProject, VisibleProjects } from '../application/ports/visible-projects.js';

/** Fake of the projects port: every member sees the given projects. */
export class InMemoryVisibleProjects extends VisibleProjects {
  constructor(private readonly projects: VisibleProject[]) {
    super();
  }

  listFor(): Promise<VisibleProject[]> {
    return Promise.resolve(this.projects);
  }
}

/** Fake of the issues port. It holds only the issues that are not deleted. */
export class InMemoryIssueRefs extends IssueRefs {
  constructor(private readonly issues: IssueRef[]) {
    super();
  }

  findByIds(_organizationId: string, ids: readonly string[]): Promise<IssueRef[]> {
    return Promise.resolve(this.issues.filter((issue) => ids.includes(issue.id)));
  }
}

/** Fake of the sprints port. */
export class InMemorySprintRefs extends SprintRefs {
  constructor(private readonly sprints: SprintRef[]) {
    super();
  }

  findByIds(_organizationId: string, ids: readonly string[]): Promise<SprintRef[]> {
    return Promise.resolve(this.sprints.filter((sprint) => ids.includes(sprint.id)));
  }
}

/** Fake of the users port. It holds only the users who are not deleted. */
export class InMemoryNotificationUsers extends NotificationUsers {
  constructor(private readonly users: NotificationUser[]) {
    super();
  }

  findByIds(ids: readonly string[]): Promise<NotificationUser[]> {
    return Promise.resolve(this.users.filter((user) => ids.includes(user.userId)));
  }
}
