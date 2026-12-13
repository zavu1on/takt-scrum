import { ProjectCreator } from './project-creator.js';
import { ProjectDescription } from './project-description.js';
import { ProjectKey } from './project-key.js';
import { ProjectMember } from './project-member.js';
import { ProjectName } from './project-name.js';
import { ProjectRoles } from './project-roles.js';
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
}
