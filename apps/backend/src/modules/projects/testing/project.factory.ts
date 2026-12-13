import type { ScrumRoles } from '../domain/project-access.js';
import { ProjectDescription } from '../domain/project-description.js';
import { ProjectKey } from '../domain/project-key.js';
import { ProjectMember } from '../domain/project-member.js';
import { ProjectName } from '../domain/project-name.js';
import { ProjectRoles } from '../domain/project-roles.js';
import { Project } from '../domain/project.js';
import { SprintLength } from '../domain/sprint-length.js';

const DEFAULT_TIME = new Date('2026-12-01T09:00:00Z');

export interface AProjectOptions {
  id?: string;
  organizationId?: string;
  key?: string;
  name?: string;
  description?: string | null;
  sprintLength?: number;
  archivedAt?: Date | null;
  /** Replaces the default Lead member. */
  members?: ProjectMember[];
}

/** Builds a stored project with one Lead. Only the fields that matter to a test are set. */
export function aProject(options: AProjectOptions = {}): Project {
  const id = options.id ?? 'project-1';
  return Project.restore({
    id,
    organizationId: options.organizationId ?? 'org-1',
    key: ProjectKey.restore(options.key ?? 'TKT'),
    name: ProjectName.restore(options.name ?? 'Takt'),
    description:
      options.description == null ? null : ProjectDescription.restore(options.description),
    sprintLength: SprintLength.restore(options.sprintLength ?? 14),
    createdAt: DEFAULT_TIME,
    archivedAt: options.archivedAt ?? null,
    members: options.members ?? [
      ProjectMember.restore({
        id: `${id}-lead`,
        membershipId: 'membership-1',
        role: ProjectRoles.Lead,
        scrumRole: null,
        addedAt: DEFAULT_TIME,
      }),
    ],
  });
}

export interface AProjectMemberOptions {
  id?: string;
  membershipId?: string;
  role?: ProjectRoles;
  scrumRole?: ScrumRoles | null;
  addedAt?: Date;
}

/** Builds a stored member. Only the fields that matter to a test are set. */
export function aProjectMember(options: AProjectMemberOptions = {}): ProjectMember {
  const membershipId = options.membershipId ?? 'membership-2';
  return ProjectMember.restore({
    id: options.id ?? `pm-${membershipId}`,
    membershipId,
    role: options.role ?? ProjectRoles.Member,
    scrumRole: options.scrumRole ?? null,
    addedAt: options.addedAt ?? DEFAULT_TIME,
  });
}
