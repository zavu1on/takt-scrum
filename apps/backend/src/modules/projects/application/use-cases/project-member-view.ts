import type { ProjectMember } from '../../domain/project-member.js';
import type { OrganizationMemberInfo } from '../ports/organization-member-directory.js';

/** A project member together with the user data from the organization. */
export interface ProjectMemberView {
  member: ProjectMember;
  info: OrganizationMemberInfo;
}
