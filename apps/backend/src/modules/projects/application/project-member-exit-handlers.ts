import { Injectable } from '@nestjs/common';

/** Members of one project who can no longer work on its issues. */
export interface ProjectMemberExit {
  organizationId: string;
  projectId: string;
  userIds: string[];
  /** The user who removed or demoted the member. */
  actorUserId: string;
}

export type ProjectMemberExitHandler = (exit: ProjectMemberExit) => Promise<void>;

/**
 * The way for other contexts to learn that a member was removed from a project or lost the right
 * to work on its issues (demoted to Viewer). Handlers run inside the transaction of the action, so
 * an error in a handler rolls the action back.
 */
@Injectable()
export class ProjectMemberExitHandlers {
  private readonly handlers: ProjectMemberExitHandler[] = [];

  register(handler: ProjectMemberExitHandler): void {
    this.handlers.push(handler);
  }

  /** Calls the handlers one by one. */
  async notify(exit: ProjectMemberExit): Promise<void> {
    for (const handler of this.handlers) {
      await handler(exit);
    }
  }
}
