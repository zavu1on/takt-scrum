import type {
  Project as ProjectRow,
  ProjectMember as ProjectMemberRow,
} from '../../../generated/prisma/client.js';
import type { ScrumRoles } from '../domain/project-access.js';
import { ProjectDescription } from '../domain/project-description.js';
import { ProjectKey } from '../domain/project-key.js';
import { ProjectMember } from '../domain/project-member.js';
import { ProjectName } from '../domain/project-name.js';
import { ProjectRoles } from '../domain/project-roles.js';
import { Project } from '../domain/project.js';
import { SprintLength } from '../domain/sprint-length.js';

export type ProjectWithMembers = ProjectRow & { members: ProjectMemberRow[] };

/** Converts between database rows and the `Project` aggregate. */
export const projectMapper = {
  toDomain(row: ProjectWithMembers): Project {
    return Project.restore({
      id: row.id,
      organizationId: row.organizationId,
      key: ProjectKey.restore(row.key),
      name: ProjectName.restore(row.name),
      description: row.description === null ? null : ProjectDescription.restore(row.description),
      sprintLength: SprintLength.restore(row.defaultSprintDays),
      createdAt: row.createdAt,
      archivedAt: row.archivedAt,
      members: row.members.map((member) =>
        ProjectMember.restore({
          id: member.id,
          membershipId: member.membershipId,
          // The Prisma enum and the domain enum hold the same literal values.
          role: member.role as ProjectRoles,
          scrumRole: member.scrumRole as ScrumRoles | null,
          addedAt: member.createdAt,
        }),
      ),
    });
  },

  toProjectColumns(project: Project) {
    return {
      organizationId: project.organizationId,
      name: project.name.value,
      key: project.key.value,
      description: project.description?.value ?? null,
      defaultSprintDays: project.sprintLength.days,
      archivedAt: project.archivedAt,
    };
  },

  toMemberColumns(project: Project, member: ProjectMember) {
    return {
      id: member.id,
      organizationId: project.organizationId,
      projectId: project.id,
      membershipId: member.membershipId,
      role: member.role,
      scrumRole: member.scrumRole,
      createdAt: member.addedAt,
    };
  },
};
