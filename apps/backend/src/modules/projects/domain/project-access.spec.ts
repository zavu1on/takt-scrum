import { describe, expect, it } from 'vitest';
import { ProjectMember } from './project-member.js';
import {
  AccessOrganizationRoles,
  ProjectAccess,
  ProjectPermissions,
  ScrumRoles,
} from './project-access.js';
import { ProjectRoles } from './project-roles.js';

const P = ProjectPermissions;

function aMember(role: ProjectRoles, scrumRole: ScrumRoles | null = null): ProjectMember {
  return ProjectMember.restore({
    id: 'pm-1',
    membershipId: 'ms-1',
    role,
    scrumRole,
    addedAt: new Date(),
  });
}

const ALL = [
  P.View,
  P.EditIssues,
  P.Comment,
  P.MoveIssues,
  P.RankBacklog,
  P.ManageSprints,
  P.CheckIn,
  P.JoinRetro,
  P.ManageMembers,
  P.ManageSettings,
];

describe('ProjectAccess effective role', () => {
  it('makes an Owner outside the project a Lead without a scrum role', () => {
    const access = ProjectAccess.of(AccessOrganizationRoles.Owner, null);
    expect(access.role).toBe(ProjectRoles.Lead);
    expect(access.scrumRole).toBeNull();
  });

  it('makes an Admin with the explicit Viewer role a Lead', () => {
    const access = ProjectAccess.of(AccessOrganizationRoles.Admin, aMember(ProjectRoles.Viewer));
    expect(access.role).toBe(ProjectRoles.Lead);
  });

  it('uses the explicit role and scrum role of a project member', () => {
    const access = ProjectAccess.of(
      AccessOrganizationRoles.Member,
      aMember(ProjectRoles.Member, ScrumRoles.Developer),
    );
    expect(access.role).toBe(ProjectRoles.Member);
    expect(access.scrumRole).toBe(ScrumRoles.Developer);
  });

  it('makes an organization Member outside the project a Viewer without a scrum role', () => {
    const access = ProjectAccess.of(AccessOrganizationRoles.Member, null);
    expect(access.role).toBe(ProjectRoles.Viewer);
    expect(access.scrumRole).toBeNull();
  });
});

describe('ProjectAccess permissions', () => {
  it('gives a Lead every action', () => {
    const access = ProjectAccess.of(AccessOrganizationRoles.Member, aMember(ProjectRoles.Lead));
    expect(access.permissions).toEqual(ALL);
    expect(ALL.every((p) => access.can(p))).toBe(true);
  });

  it('gives a Member everything except sprints, members and settings', () => {
    const access = ProjectAccess.of(AccessOrganizationRoles.Member, aMember(ProjectRoles.Member));
    expect(access.permissions).toEqual([
      P.View,
      P.EditIssues,
      P.Comment,
      P.MoveIssues,
      P.RankBacklog,
      P.CheckIn,
      P.JoinRetro,
    ]);
    expect(access.can(P.ManageSprints)).toBe(false);
    expect(access.can(P.ManageMembers)).toBe(false);
    expect(access.can(P.ManageSettings)).toBe(false);
  });

  it('gives a Viewer only view and comment', () => {
    const access = ProjectAccess.of(AccessOrganizationRoles.Member, null);
    expect(access.permissions).toEqual([P.View, P.Comment]);
  });
});

describe('ProjectAccess scrum role', () => {
  it.each([ScrumRoles.ScrumMaster, ScrumRoles.ProductOwner])(
    'lets a Member with the %s scrum role manage sprints',
    (scrumRole) => {
      const access = ProjectAccess.of(
        AccessOrganizationRoles.Member,
        aMember(ProjectRoles.Member, scrumRole),
      );
      expect(access.can(P.ManageSprints)).toBe(true);
      expect(access.can(P.ManageMembers)).toBe(false);
      expect(access.can(P.ManageSettings)).toBe(false);
    },
  );

  it('does not let a Member with the Developer scrum role manage sprints', () => {
    const access = ProjectAccess.of(
      AccessOrganizationRoles.Member,
      aMember(ProjectRoles.Member, ScrumRoles.Developer),
    );
    expect(access.can(P.ManageSprints)).toBe(false);
  });

  it('does not let a Viewer with the Scrum Master scrum role manage sprints', () => {
    const access = ProjectAccess.of(
      AccessOrganizationRoles.Member,
      aMember(ProjectRoles.Viewer, ScrumRoles.ScrumMaster),
    );
    expect(access.permissions).toEqual([P.View, P.Comment]);
  });
});
