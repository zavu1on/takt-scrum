import type { SprintGoal } from './sprint-goal.js';
import { SprintCommitment } from './sprint-commitment.js';
import { SprintCompletion, type CompletionIssue } from './sprint-completion.js';
import type { SprintName } from './sprint-name.js';
import type { SprintPeriod } from './sprint-period.js';
import { SprintStatuses } from './sprint-statuses.js';
import {
  ActiveSprintExistsError,
  SprintHasNoIssuesError,
  SprintNotActiveError,
  SprintNotPlannedError,
} from './sprints.errors.js';

export interface SprintState {
  id: string;
  organizationId: string;
  projectId: string;
  number: number;
  name: SprintName;
  status: SprintStatuses;
  period: SprintPeriod;
  goal: SprintGoal | null;
  startedAt: Date | null;
  committedPoints: number | null;
  /** Points of the done issues at the completion; null until the sprint is completed. */
  completedPoints: number | null;
  completedAt: Date | null;
}

export interface CompleteSprintInput {
  /** The issues that are in the sprint now, in rank order. */
  issues: readonly CompletionIssue[];
  at: Date;
}

export interface StartSprintInput {
  goal: SprintGoal;
  period: SprintPeriod;
  issues: readonly { issueId: string; storyPoints: number | null }[];
  projectHasActiveSprint: boolean;
  at: Date;
}

export interface PlanSprintInput {
  id: string;
  organizationId: string;
  projectId: string;
  number: number;
  name: SprintName;
  period: SprintPeriod;
}

/** A time-boxed iteration of a project. */
export class Sprint {
  private constructor(private readonly state: SprintState) {}

  /** Creates a sprint in the planned status. Past dates and overlap with other sprints are allowed. */
  static plan(input: PlanSprintInput): Sprint {
    return new Sprint({
      ...input,
      status: SprintStatuses.Planned,
      goal: null,
      startedAt: null,
      committedPoints: null,
      completedPoints: null,
      completedAt: null,
    });
  }

  /** Restores a stored sprint. The creation rules are not checked. */
  static restore(state: SprintState): Sprint {
    return new Sprint(state);
  }

  /**
   * Starts the sprint with its goal and period and takes the commitment snapshot.
   * The state does not change when a rule fails.
   * @throws SprintNotPlannedError when the sprint is not planned
   * @throws ActiveSprintExistsError when another sprint of the project is active
   * @throws SprintHasNoIssuesError when the sprint has no issues
   */
  start(input: StartSprintInput): SprintCommitment {
    if (this.state.status !== SprintStatuses.Planned) {
      throw new SprintNotPlannedError('Only a planned sprint can start');
    }
    if (input.projectHasActiveSprint) {
      throw new ActiveSprintExistsError('The project already has an active sprint');
    }
    if (input.issues.length === 0) {
      throw new SprintHasNoIssuesError('A sprint without issues cannot start');
    }
    const commitment = SprintCommitment.snapshot(input.issues, input.at);
    this.state.status = SprintStatuses.Active;
    this.state.goal = input.goal;
    this.state.period = input.period;
    this.state.startedAt = input.at;
    this.state.committedPoints = commitment.points;
    return commitment;
  }

  /**
   * Completes the sprint and takes its result. The dates, the goal and the commitment stay.
   * The state does not change when the rule fails.
   * @throws SprintNotActiveError when the sprint is not active
   */
  complete(input: CompleteSprintInput): SprintCompletion {
    if (this.state.status !== SprintStatuses.Active) {
      throw new SprintNotActiveError('Only an active sprint can be completed');
    }
    const completion = SprintCompletion.of(input.issues);
    this.state.status = SprintStatuses.Completed;
    this.state.completedAt = input.at;
    this.state.completedPoints = completion.points;
    return completion;
  }

  /**
   * Guards the scope log: only an active sprint records scope changes.
   * @throws SprintNotActiveError when the sprint is not active
   */
  assertScopeOpen(): void {
    if (this.state.status !== SprintStatuses.Active) {
      throw new SprintNotActiveError('Only an active sprint records scope changes');
    }
  }

  get id(): string {
    return this.state.id;
  }
  get organizationId(): string {
    return this.state.organizationId;
  }
  get projectId(): string {
    return this.state.projectId;
  }
  get number(): number {
    return this.state.number;
  }
  get name(): SprintName {
    return this.state.name;
  }
  get status(): SprintStatuses {
    return this.state.status;
  }
  get period(): SprintPeriod {
    return this.state.period;
  }
  get goal(): SprintGoal | null {
    return this.state.goal;
  }
  get startedAt(): Date | null {
    return this.state.startedAt;
  }
  get committedPoints(): number | null {
    return this.state.committedPoints;
  }
  get completedPoints(): number | null {
    return this.state.completedPoints;
  }
  get completedAt(): Date | null {
    return this.state.completedAt;
  }
}
