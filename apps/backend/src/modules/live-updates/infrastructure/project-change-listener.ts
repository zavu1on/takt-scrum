import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../prisma/unit-of-work.js';
import type { IssueAction } from '../../issues/application/issue-action-handlers.js';
import type { RetroChange } from '../../retro/application/retro-change-handlers.js';
import { ProjectChangeKinds, ProjectChanges } from '../application/ports/project-changes.js';

/**
 * Turns the actions of other contexts into messages of the project stream. It runs inside their
 * transactions, so it only keeps the message for after the commit.
 */
@Injectable()
export class ProjectChangeListener {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly changes: ProjectChanges,
  ) {}

  onIssueAction(action: IssueAction): Promise<void> {
    if (!changesBoard(action)) return Promise.resolve();
    return this.changed(action.projectId, ProjectChangeKinds.Board);
  }

  onRetroChange({ projectId }: RetroChange): Promise<void> {
    return this.changed(projectId, ProjectChangeKinds.Retro);
  }

  private changed(projectId: string, kind: ProjectChangeKinds): Promise<void> {
    return this.unitOfWork.afterCommit(`live-updates:${kind}:${projectId}`, () => {
      this.changes.announce({ projectId, kind });
      return Promise.resolve();
    });
  }
}

/** An issue of a planned sprint counts too: telling it apart would need a query in the action. */
function changesBoard(action: IssueAction): boolean {
  switch (action.kind) {
    case 'issueChanged':
    case 'issueBlockChanged':
    case 'issueDeleted':
      return action.sprintId !== null;
    case 'issueSprintChanged':
      return true;
    case 'commentAdded':
    case 'mentionsAdded':
    case 'commentDeleted':
      return false;
  }
}
