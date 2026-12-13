import type { ScrumRoles } from './project-access.js';
import { ProjectCreator } from './project-creator.js';
import { ProjectDescription } from './project-description.js';
import { ProjectKey } from './project-key.js';
import { ProjectMember } from './project-member.js';
import { ProjectName } from './project-name.js';
import { ProjectRoles } from './project-roles.js';
import {
  AlreadyProjectMemberError,
  LastProjectLeadError,
  ProjectMemberNotFoundError,
} from './projects.errors.js';
import { SprintLength } from './sprint-length.js';

export interface CreateProjectInput {
  organizationId: string;
  /** Id of the first member, the creator. */
  memberId: string;
  key: string;
  name: string;
  description?: string | null;
  sprintLength?: number;
}

export interface ProjectState {
  id: string;
  organizationId: string;
  key: ProjectKey;
  name: ProjectName;
  description: ProjectDescription | null;
  sprintLength: SprintLength;
  createdAt: Date;
  archivedAt: Date | null;
  members: ProjectMember[];
}

/** A project of an organization. The creator becomes its only member with the Lead role. */
export class Project {
  private constructor(private readonly state: ProjectState) {}

  /**
   * @throws ProjectCreationForbiddenError never here: the creator is already checked by `ProjectCreator.of`
   * @throws InvalidProjectKeyError, InvalidProjectNameError, InvalidProjectDescriptionError, InvalidSprintLengthError when a field is invalid
   */
  static create(
    input: CreateProjectInput,
    creator: ProjectCreator,
    id: string,
    now: Date,
  ): Project {
    return new Project({
      id,
      organizationId: input.organizationId,
      key: ProjectKey.create(input.key),
      name: ProjectName.create(input.name),
      description: ProjectDescription.create(input.description),
      sprintLength: SprintLength.create(input.sprintLength),
      createdAt: now,
      archivedAt: null,
      members: [
        ProjectMember.create({
          id: input.memberId,
          membershipId: creator.membershipId,
          role: ProjectRoles.Lead,
          scrumRole: null,
          addedAt: now,
        }),
      ],
    });
  }

  /** Restores a stored project without the creation checks. */
  static restore(state: ProjectState): Project {
    return new Project({ ...state, members: [...state.members] });
  }

  get id() {
    return this.state.id;
  }
  get organizationId() {
    return this.state.organizationId;
  }
  get key() {
    return this.state.key;
  }
  get name() {
    return this.state.name;
  }
  get description() {
    return this.state.description;
  }
  get sprintLength() {
    return this.state.sprintLength;
  }
  get createdAt() {
    return this.state.createdAt;
  }
  get archivedAt() {
    return this.state.archivedAt;
  }
  get members(): readonly ProjectMember[] {
    return this.state.members;
  }

  memberByMembershipId(membershipId: string): ProjectMember | undefined {
    return this.state.members.find((member) => member.membershipId === membershipId);
  }

  /**
   * Adds a participant. The caller checks that the membership is active in the organization.
   * @throws AlreadyProjectMemberError when the membership is already a member
   */
  addMember(input: {
    id: string;
    membershipId: string;
    role: ProjectRoles;
    scrumRole: ScrumRoles | null;
    addedAt: Date;
  }): ProjectMember {
    if (this.memberByMembershipId(input.membershipId) !== undefined) {
      throw new AlreadyProjectMemberError(`Already a project member: ${input.membershipId}`);
    }
    const member = ProjectMember.create(input);
    this.state.members.push(member);
    return member;
  }

  /**
   * Changes the role, the scrum role or both. A `null` scrum role clears it, a missing field stays.
   * @throws ProjectMemberNotFoundError when the membership is not a member
   * @throws LastProjectLeadError when the project would have no explicit Lead
   */
  changeMember(
    membershipId: string,
    change: { role?: ProjectRoles; scrumRole?: ScrumRoles | null },
  ): ProjectMember {
    const current = this.requireMember(membershipId);
    const changed = current.with(change);
    if (current.role === ProjectRoles.Lead && changed.role !== ProjectRoles.Lead) {
      this.requireAnotherLead(membershipId);
    }
    this.state.members[this.state.members.indexOf(current)] = changed;
    return changed;
  }

  /**
   * @throws ProjectMemberNotFoundError when the membership is not a member
   * @throws LastProjectLeadError when the member is the only explicit Lead
   */
  removeMember(membershipId: string): void {
    const current = this.requireMember(membershipId);
    if (current.role === ProjectRoles.Lead) this.requireAnotherLead(membershipId);
    this.state.members.splice(this.state.members.indexOf(current), 1);
  }

  /** Removes the memberships that left the organization. The last Lead rule does not apply here. */
  dropMemberships(membershipIds: string[]): void {
    this.state.members = this.state.members.filter(
      (member) => !membershipIds.includes(member.membershipId),
    );
  }

  private requireMember(membershipId: string): ProjectMember {
    const member = this.memberByMembershipId(membershipId);
    if (member === undefined) {
      throw new ProjectMemberNotFoundError(`Not a project member: ${membershipId}`);
    }
    return member;
  }

  private requireAnotherLead(membershipId: string): void {
    const another = this.state.members.some(
      (member) => member.membershipId !== membershipId && member.role === ProjectRoles.Lead,
    );
    if (!another) throw new LastProjectLeadError('The project needs at least one Lead');
  }
}
