import type { MemberResponse, ProjectMemberResponse } from '@takt/contracts';

/**
 * The organization members who can still be added to the project.
 * @param organizationMembers Active members of the organization.
 * @param projectMembers Current members of the project.
 */
export function projectMemberCandidates(
  organizationMembers: MemberResponse[],
  projectMembers: ProjectMemberResponse[],
): MemberResponse[] {
  const inProject = new Set(projectMembers.map((member) => member.userId));
  return organizationMembers.filter((member) => !inProject.has(member.userId));
}
