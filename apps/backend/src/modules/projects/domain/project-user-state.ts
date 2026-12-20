export interface ProjectUserStateData {
  projectId: string;
  membershipId: string;
  favoritedAt: Date | null;
  lastOpenedAt: Date | null;
}

/** Personal marks of one organization member about a project: the favorite star and the last opening. */
export class ProjectUserState {
  private constructor(private readonly state: ProjectUserStateData) {}

  /** State of a member who has not marked or opened the project yet. */
  static initial(projectId: string, membershipId: string): ProjectUserState {
    return new ProjectUserState({ projectId, membershipId, favoritedAt: null, lastOpenedAt: null });
  }

  /** Restores a stored state without checks. */
  static restore(state: ProjectUserStateData): ProjectUserState {
    return new ProjectUserState({ ...state });
  }

  get projectId() {
    return this.state.projectId;
  }
  get membershipId() {
    return this.state.membershipId;
  }
  get favoritedAt() {
    return this.state.favoritedAt;
  }
  get lastOpenedAt() {
    return this.state.lastOpenedAt;
  }
  get isFavorite() {
    return this.state.favoritedAt !== null;
  }

  /** Marks the project as favorite. A repeated mark keeps the first time. */
  markFavorite(now: Date): void {
    this.state.favoritedAt ??= now;
  }

  /** Removes the mark. Nothing happens when there is no mark. */
  unmarkFavorite(): void {
    this.state.favoritedAt = null;
  }

  /** Remembers the time of the latest opening, replacing the previous one. */
  recordOpening(now: Date): void {
    this.state.lastOpenedAt = now;
  }
}
