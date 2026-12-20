import { IssueParticipants } from '../application/ports/issue-participants.js';

/** Fake of the participants port for unit tests. Nobody is a member until it is added. */
export class FakeIssueParticipants extends IssueParticipants {
  private readonly projectMembers = new Set<string>();
  private readonly organizationMembers = new Set<string>();

  /** Makes the user an active member of the organization and of the project. */
  addProjectMember(userId: string): void {
    this.projectMembers.add(userId);
    this.organizationMembers.add(userId);
  }

  /** Makes the user an active member of the organization only. */
  addOrganizationMember(userId: string): void {
    this.organizationMembers.add(userId);
  }

  projectMembersAmong(
    _organizationId: string,
    _projectId: string,
    userIds: readonly string[],
  ): Promise<string[]> {
    return Promise.resolve([...new Set(userIds)].filter((id) => this.projectMembers.has(id)));
  }

  activeMembersAmong(_organizationId: string, userIds: readonly string[]): Promise<string[]> {
    return Promise.resolve([...new Set(userIds)].filter((id) => this.organizationMembers.has(id)));
  }
}
