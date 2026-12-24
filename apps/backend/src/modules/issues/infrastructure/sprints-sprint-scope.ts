import { Injectable } from '@nestjs/common';
import { AddIssueToSprintScopeUseCase } from '../../sprints/application/use-cases/add-issue-to-sprint-scope.use-case.js';
import { RecordSprintEstimateChangeUseCase } from '../../sprints/application/use-cases/record-sprint-estimate-change.use-case.js';
import { RemoveIssueFromSprintScopeUseCase } from '../../sprints/application/use-cases/remove-issue-from-sprint-scope.use-case.js';
import {
  SprintScope,
  type EstimateChangedCommand,
  type IssueAddedCommand,
  type IssueRemovedCommand,
} from '../application/ports/sprint-scope.js';

/** The scope port on the use cases that the sprints context owns. */
@Injectable()
export class SprintsSprintScope extends SprintScope {
  constructor(
    private readonly addIssue: AddIssueToSprintScopeUseCase,
    private readonly removeIssue: RemoveIssueFromSprintScopeUseCase,
    private readonly recordEstimate: RecordSprintEstimateChangeUseCase,
  ) {
    super();
  }

  issueAdded(command: IssueAddedCommand): Promise<void> {
    return this.addIssue.execute(command);
  }

  issueRemoved(command: IssueRemovedCommand): Promise<void> {
    return this.removeIssue.execute(command);
  }

  estimateChanged(command: EstimateChangedCommand): Promise<void> {
    return this.recordEstimate.execute(command);
  }
}
