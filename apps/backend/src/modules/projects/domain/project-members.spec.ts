import { describe, expect, it } from 'vitest';
import { aProject, aProjectMember } from '../testing/project.factory.js';
import { ScrumRoles } from './project-access.js';
import { ProjectRoles } from './project-roles.js';
import {
  AlreadyProjectMemberError,
  LastProjectLeadError,
  ProjectMemberNotFoundError,
} from './projects.errors.js';

const ADDED_AT = new Date('2026-12-05T10:00:00Z');
const vera = { id: 'pm-vera', membershipId: 'vera', addedAt: ADDED_AT };

describe('Project members', () => {
  describe('adding a member', () => {
    it('adds a member with a role and a scrum role', () => {
      const project = aProject();

      const member = project.addMember({
        ...vera,
        role: ProjectRoles.Member,
        scrumRole: ScrumRoles.ScrumMaster,
      });

      expect(member).toMatchObject({
        membershipId: 'vera',
        role: ProjectRoles.Member,
        scrumRole: ScrumRoles.ScrumMaster,
        addedAt: ADDED_AT,
      });
      expect(project.memberByMembershipId('vera')).toBe(member);
      expect(project.members).toHaveLength(2);
    });

    it('adds a member without a scrum role', () => {
      const project = aProject();

      const member = project.addMember({ ...vera, role: ProjectRoles.Viewer, scrumRole: null });

      expect(member.role).toBe(ProjectRoles.Viewer);
      expect(member.scrumRole).toBeNull();
    });

    it('refuses to add a member who is already in the project and keeps the role', () => {
      const project = aProject({ members: [aProjectMember({ membershipId: 'vera' })] });

      expect(() =>
        project.addMember({ ...vera, role: ProjectRoles.Lead, scrumRole: null }),
      ).toThrow(AlreadyProjectMemberError);
      expect(project.memberByMembershipId('vera')?.role).toBe(ProjectRoles.Member);
    });
  });

  describe('changing a member', () => {
    const withVera = (options: Parameters<typeof aProjectMember>[0] = {}) =>
      aProject({
        members: [
          aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead }),
          aProjectMember({ membershipId: 'vera', ...options }),
        ],
      });

    it('changes the role of a member', () => {
      const project = withVera();

      project.changeMember('vera', { role: ProjectRoles.Viewer });

      expect(project.memberByMembershipId('vera')?.role).toBe(ProjectRoles.Viewer);
    });

    it('assigns a scrum role and keeps the role', () => {
      const project = withVera();

      project.changeMember('vera', { scrumRole: ScrumRoles.ProductOwner });

      expect(project.memberByMembershipId('vera')).toMatchObject({
        role: ProjectRoles.Member,
        scrumRole: ScrumRoles.ProductOwner,
      });
    });

    it('clears the scrum role with null and keeps it when the field is missing', () => {
      const project = withVera({ scrumRole: ScrumRoles.Developer });

      project.changeMember('vera', { role: ProjectRoles.Viewer });
      expect(project.memberByMembershipId('vera')?.scrumRole).toBe(ScrumRoles.Developer);

      project.changeMember('vera', { scrumRole: null });
      expect(project.memberByMembershipId('vera')?.scrumRole).toBeNull();
    });

    it('allows several Product Owners', () => {
      const project = withVera({ scrumRole: ScrumRoles.ProductOwner });

      project.changeMember('anna', { scrumRole: ScrumRoles.ProductOwner });

      expect(project.members.map((member) => member.scrumRole)).toEqual([
        ScrumRoles.ProductOwner,
        ScrumRoles.ProductOwner,
      ]);
    });

    it('refuses to change a membership that is not a member', () => {
      const project = withVera();

      expect(() => project.changeMember('gleb', { role: ProjectRoles.Viewer })).toThrow(
        ProjectMemberNotFoundError,
      );
    });

    it('refuses to demote the last Lead and keeps the role', () => {
      const project = withVera();

      expect(() => project.changeMember('anna', { role: ProjectRoles.Member })).toThrow(
        LastProjectLeadError,
      );
      expect(project.memberByMembershipId('anna')?.role).toBe(ProjectRoles.Lead);
    });

    it('lets the last Lead change the scrum role', () => {
      const project = withVera();

      project.changeMember('anna', { scrumRole: ScrumRoles.ScrumMaster });

      expect(project.memberByMembershipId('anna')?.scrumRole).toBe(ScrumRoles.ScrumMaster);
    });

    it('lets one of two Leads demote themselves', () => {
      const project = withVera({ role: ProjectRoles.Lead });

      project.changeMember('anna', { role: ProjectRoles.Member });

      expect(project.members.filter((member) => member.role === ProjectRoles.Lead)).toHaveLength(1);
    });
  });

  describe('removing a member', () => {
    const withVera = (role = ProjectRoles.Member) =>
      aProject({
        members: [
          aProjectMember({ membershipId: 'anna', role: ProjectRoles.Lead }),
          aProjectMember({ membershipId: 'vera', role }),
        ],
      });

    it('removes a member', () => {
      const project = withVera();

      project.removeMember('vera');

      expect(project.memberByMembershipId('vera')).toBeUndefined();
      expect(project.members).toHaveLength(1);
    });

    it('refuses to remove a membership that is not a member', () => {
      expect(() => withVera().removeMember('gleb')).toThrow(ProjectMemberNotFoundError);
    });

    it('refuses to remove the last Lead', () => {
      const project = withVera();

      expect(() => project.removeMember('anna')).toThrow(LastProjectLeadError);
      expect(project.members).toHaveLength(2);
    });

    it('removes one of two Leads', () => {
      const project = withVera(ProjectRoles.Lead);

      project.removeMember('anna');

      expect(project.members.map((member) => member.membershipId)).toEqual(['vera']);
    });
  });

  describe('members leaving the organization', () => {
    it('drops the memberships and may leave the project without a Lead', () => {
      const project = aProject({
        members: [
          aProjectMember({ membershipId: 'vera', role: ProjectRoles.Lead }),
          aProjectMember({ membershipId: 'gleb' }),
        ],
      });

      project.dropMemberships(['vera', 'unknown']);

      expect(project.members.map((member) => member.membershipId)).toEqual(['gleb']);
    });
  });
});
