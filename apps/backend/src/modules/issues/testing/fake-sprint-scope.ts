import {
  SprintScope,
  type EstimateChangedCommand,
  type IssueAddedCommand,
  type IssueRemovedCommand,
} from '../application/ports/sprint-scope.js';

/** Fake of the scope port: keeps the commands it received, in order. */
export class FakeSprintScope extends SprintScope {
  readonly added: IssueAddedCommand[] = [];
  readonly removed: IssueRemovedCommand[] = [];
  readonly estimateChanges: EstimateChangedCommand[] = [];

  issueAdded(command: IssueAddedCommand): Promise<void> {
    this.added.push(command);
    return Promise.resolve();
  }

  issueRemoved(command: IssueRemovedCommand): Promise<void> {
    this.removed.push(command);
    return Promise.resolve();
  }

  estimateChanged(command: EstimateChangedCommand): Promise<void> {
    this.estimateChanges.push(command);
    return Promise.resolve();
  }
}
