import { Injectable } from '@nestjs/common';
import { SprintProgress } from '../../domain/sprint-progress.js';
import type { SprintPulseReading } from '../../domain/sprint-pulse-reading.js';
import type { Sprint } from '../../domain/sprint.js';
import { SprintRepository } from '../ports/sprint.repository.js';
import { VisibleProjects } from '../ports/visible-projects.js';
import { SprintIssuesGateway } from '../sprint-issues-gateway.js';
import { SprintPulseGateway } from '../sprint-pulse-gateway.js';

export interface GetActiveSprintCardsCommand {
  organizationId: string;
  membershipId: string;
}

/** What one card of the organization home shows. */
export interface ActiveSprintCard {
  project: { key: string; name: string };
  sprint: Sprint;
  progress: SprintProgress;
  pulse: SprintPulseReading;
}

/** Reads the active sprints of the organization for the home of a member. Takes no locks. */
@Injectable()
export class GetActiveSprintCardsUseCase {
  constructor(
    private readonly projects: VisibleProjects,
    private readonly sprints: SprintRepository,
    private readonly issues: SprintIssuesGateway,
    private readonly pulses: SprintPulseGateway,
  ) {}

  /** @returns the cards in the order of the project list of the member */
  async execute(command: GetActiveSprintCardsCommand): Promise<ActiveSprintCard[]> {
    const projects = await this.projects.listFor(command.organizationId, command.membershipId);
    const active = await this.sprints.listActive(projects.map((project) => project.id));
    const sprints = new Map(active.map((sprint) => [sprint.projectId, sprint]));
    // A project has at most one active sprint, so the order of the projects is the order of cards.
    const listed = projects.flatMap(({ id, key, name }) => {
      const sprint = sprints.get(id);
      return sprint === undefined ? [] : [{ project: { key, name }, sprint }];
    });
    const pulses = await this.pulses.measure({
      organizationId: command.organizationId,
      sprints: listed.map(({ project, sprint }) => ({
        sprintId: sprint.id,
        projectId: sprint.projectId,
        projectKey: project.key,
      })),
    });
    // A sprint without a Pulse was completed after the list was read.
    return Promise.all(
      listed.flatMap(({ project, sprint }) => {
        const pulse = pulses.get(sprint.id);
        return pulse === undefined ? [] : [this.cardOf(project, sprint, pulse)];
      }),
    );
  }

  private async cardOf(
    project: ActiveSprintCard['project'],
    sprint: Sprint,
    pulse: SprintPulseReading,
  ): Promise<ActiveSprintCard> {
    const issues = await this.issues.progressIssues(sprint.projectId, sprint.id);
    return { project, sprint, progress: SprintProgress.of(issues), pulse };
  }
}
