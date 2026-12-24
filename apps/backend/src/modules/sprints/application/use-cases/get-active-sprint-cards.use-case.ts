import { Injectable } from '@nestjs/common';
import { SprintProgress } from '../../domain/sprint-progress.js';
import type { Sprint } from '../../domain/sprint.js';
import { SprintRepository } from '../ports/sprint.repository.js';
import { VisibleProjects } from '../ports/visible-projects.js';
import { SprintIssuesGateway } from '../sprint-issues-gateway.js';

export interface GetActiveSprintCardsCommand {
  organizationId: string;
  membershipId: string;
}

/** What one card of the organization home shows. */
export interface ActiveSprintCard {
  project: { key: string; name: string };
  sprint: Sprint;
  progress: SprintProgress;
}

/** Reads the active sprints of the organization for the home of a member. Takes no locks. */
@Injectable()
export class GetActiveSprintCardsUseCase {
  constructor(
    private readonly projects: VisibleProjects,
    private readonly sprints: SprintRepository,
    private readonly issues: SprintIssuesGateway,
  ) {}

  /** @returns the cards in the order of the project list of the member */
  async execute(command: GetActiveSprintCardsCommand): Promise<ActiveSprintCard[]> {
    const projects = await this.projects.listFor(command.organizationId, command.membershipId);
    const active = await this.sprints.listActive(projects.map((project) => project.id));
    const sprints = new Map(active.map((sprint) => [sprint.projectId, sprint]));
    // A project has at most one active sprint, so the order of the projects is the order of cards.
    return Promise.all(
      projects.flatMap(({ id, key, name }) => {
        const sprint = sprints.get(id);
        return sprint === undefined ? [] : [this.cardOf({ key, name }, sprint)];
      }),
    );
  }

  private async cardOf(
    project: ActiveSprintCard['project'],
    sprint: Sprint,
  ): Promise<ActiveSprintCard> {
    const issues = await this.issues.progressIssues(sprint.projectId, sprint.id);
    return { project, sprint, progress: SprintProgress.of(issues) };
  }
}
