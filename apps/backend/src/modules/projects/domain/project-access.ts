import type { ProjectMember } from './project-member.js';
import { ProjectRoles } from './project-roles.js';

/** Organization role of the user. The projects context keeps its own copy to stay independent. */
export enum AccessOrganizationRoles {
  Owner = 'owner',
  Admin = 'admin',
  Member = 'member',
}

/** A label of a member in a Scrum team. It only widens the rights of a project Member. */
export enum ScrumRoles {
  ProductOwner = 'product_owner',
  ScrumMaster = 'scrum_master',
  Developer = 'developer',
}

/** Actions of the project rights matrix, in the order of the matrix. */
export enum ProjectPermissions {
  View = 'view',
  EditIssues = 'edit_issues',
  Comment = 'comment',
  MoveIssues = 'move_issues',
  RankBacklog = 'rank_backlog',
  ManageSprints = 'manage_sprints',
  CheckIn = 'check_in',
  JoinRetro = 'join_retro',
  ManageMembers = 'manage_members',
  ManageSettings = 'manage_settings',
}

const P = ProjectPermissions;

const MATRIX: Record<ProjectRoles, readonly ProjectPermissions[]> = {
  [ProjectRoles.Lead]: Object.values(ProjectPermissions),
  [ProjectRoles.Member]: [
    P.View,
    P.EditIssues,
    P.Comment,
    P.MoveIssues,
    P.RankBacklog,
    P.CheckIn,
    P.JoinRetro,
  ],
  [ProjectRoles.Viewer]: [P.View, P.Comment],
};

/** What a user may do in a project: the effective role, the scrum role and the allowed actions. */
export class ProjectAccess {
  private constructor(
    readonly role: ProjectRoles,
    readonly scrumRole: ScrumRoles | null,
  ) {}

  /**
   * Owner and Admin of the organization act as Lead. A project member has the explicit role.
   * Any other member of the organization is an implicit Viewer.
   * @param member the explicit participation of the user in the project, or `null`
   */
  static of(
    organizationRole: AccessOrganizationRoles,
    member: ProjectMember | null,
  ): ProjectAccess {
    const scrumRole = member?.scrumRole ?? null;
    if (organizationRole !== AccessOrganizationRoles.Member) {
      return new ProjectAccess(ProjectRoles.Lead, scrumRole);
    }
    return new ProjectAccess(member?.role ?? ProjectRoles.Viewer, scrumRole);
  }

  can(permission: ProjectPermissions): boolean {
    return this.permissions.includes(permission);
  }

  /** The allowed actions in the order of the matrix. */
  get permissions(): ProjectPermissions[] {
    const base = MATRIX[this.role];
    if (this.role === ProjectRoles.Member && this.canManageSprintsByScrumRole()) {
      return Object.values(ProjectPermissions).filter(
        (permission) => base.includes(permission) || permission === P.ManageSprints,
      );
    }
    return [...base];
  }

  private canManageSprintsByScrumRole(): boolean {
    return this.scrumRole === ScrumRoles.ScrumMaster || this.scrumRole === ScrumRoles.ProductOwner;
  }
}
