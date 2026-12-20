import { ProjectUserState } from '../../domain/project-user-state.js';
import { ProjectNotFoundError } from '../../domain/projects.errors.js';
import { ProjectUserStateRepository } from '../ports/project-user-state.repository.js';
import { ProjectRepository } from '../ports/project.repository.js';

export interface ProjectUserStateCommand {
  organizationId: string;
  membershipId: string;
  key: string;
}

/**
 * Loads the marks of the member about a project of the organization, empty ones when there are none.
 * @throws ProjectNotFoundError when the organization has no project with the key
 */
export async function loadProjectUserState(
  projects: ProjectRepository,
  states: ProjectUserStateRepository,
  command: ProjectUserStateCommand,
): Promise<ProjectUserState> {
  const project = await projects.findByKey(command.organizationId, command.key);
  if (project === null) throw new ProjectNotFoundError(`Project not found: ${command.key}`);
  return (
    (await states.find(project.id, command.membershipId)) ??
    ProjectUserState.initial(project.id, command.membershipId)
  );
}
