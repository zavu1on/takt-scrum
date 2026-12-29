/** The user who acts on a retro, with what the project allows them. */
export class RetroActor {
  constructor(
    readonly userId: string,
    /** The effective role in the project is Lead, so Owner and Admin of the organization count. */
    readonly isLead: boolean,
    readonly canJoinRetro: boolean,
  ) {}
}
