import { type ProjectKeyRef, ProjectRepository } from '../application/ports/project.repository.js';
import type { Project } from '../domain/project.js';
import { ProjectKeyTakenError } from '../domain/projects.errors.js';

/** Fake of the repository port for unit tests. */
export class InMemoryProjectRepository extends ProjectRepository {
  private readonly projects = new Map<string, Project>();

  findByKey(organizationId: string, key: string): Promise<Project | null> {
    const found = [...this.projects.values()].find(
      (project) => project.organizationId === organizationId && project.key.value === key,
    );
    return Promise.resolve(found ?? null);
  }

  listKeys(projectIds: readonly string[]): Promise<ProjectKeyRef[]> {
    return Promise.resolve(
      [...this.projects.values()]
        .filter((project) => projectIds.includes(project.id) && project.archivedAt === null)
        .map((project) => ({ id: project.id, key: project.key.value })),
    );
  }

  findByKeyForUpdate(organizationId: string, key: string): Promise<Project | null> {
    return this.findByKey(organizationId, key);
  }

  findByIdForShare(organizationId: string, projectId: string): Promise<Project | null> {
    const project = this.projects.get(projectId);
    return Promise.resolve(project?.organizationId === organizationId ? project : null);
  }

  findByMembershipsForUpdate(organizationId: string, membershipIds: string[]): Promise<Project[]> {
    return Promise.resolve(
      [...this.projects.values()].filter(
        (project) =>
          project.organizationId === organizationId &&
          project.members.some((member) => membershipIds.includes(member.membershipId)),
      ),
    );
  }

  save(project: Project): Promise<void> {
    this.projects.set(project.id, project);
    return Promise.resolve();
  }

  takenKeysStartingWith(organizationId: string, prefix: string): Promise<string[]> {
    return Promise.resolve(
      [...this.projects.values()]
        .filter((project) => project.organizationId === organizationId)
        .map((project) => project.key.value)
        .filter((key) => key.startsWith(prefix)),
    );
  }

  add(project: Project): Promise<void> {
    const clash = [...this.projects.values()].some(
      (other) =>
        other.organizationId === project.organizationId && other.key.value === project.key.value,
    );
    if (clash) {
      return Promise.reject(new ProjectKeyTakenError(`Project key is taken: ${project.key.value}`));
    }
    this.projects.set(project.id, project);
    return Promise.resolve();
  }
}
