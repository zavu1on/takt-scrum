import { ProjectRoles } from './project-roles.js';

export interface ProjectMemberState {
  id: string;
  membershipId: string;
  role: ProjectRoles;
}

/** A participant of a project. It belongs to the `Project` aggregate. */
export class ProjectMember {
  private constructor(private readonly state: ProjectMemberState) {}

  static create(input: ProjectMemberState): ProjectMember {
    return new ProjectMember({ ...input });
  }

  /** Restores a stored member without checks. */
  static restore(state: ProjectMemberState): ProjectMember {
    return new ProjectMember({ ...state });
  }

  get id() {
    return this.state.id;
  }
  get membershipId() {
    return this.state.membershipId;
  }
  get role() {
    return this.state.role;
  }
}
