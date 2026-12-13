import type { ScrumRoles } from './project-access.js';
import { ProjectRoles } from './project-roles.js';

export interface ProjectMemberState {
  id: string;
  membershipId: string;
  role: ProjectRoles;
  scrumRole: ScrumRoles | null;
  addedAt: Date;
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
  get scrumRole() {
    return this.state.scrumRole;
  }
  get addedAt() {
    return this.state.addedAt;
  }

  /** @returns a copy with the given role and scrum role; the added time stays */
  with(change: { role?: ProjectRoles; scrumRole?: ScrumRoles | null }): ProjectMember {
    return new ProjectMember({
      ...this.state,
      role: change.role ?? this.state.role,
      scrumRole: change.scrumRole === undefined ? this.state.scrumRole : change.scrumRole,
    });
  }
}
