import type { SprintName } from './sprint-name.js';
import type { SprintPeriod } from './sprint-period.js';
import { SprintStatuses } from './sprint-statuses.js';

export interface SprintState {
  id: string;
  organizationId: string;
  projectId: string;
  number: number;
  name: SprintName;
  status: SprintStatuses;
  period: SprintPeriod;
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
    return new Sprint({ ...input, status: SprintStatuses.Planned });
  }

  /** Restores a stored sprint. The creation rules are not checked. */
  static restore(state: SprintState): Sprint {
    return new Sprint(state);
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
}
