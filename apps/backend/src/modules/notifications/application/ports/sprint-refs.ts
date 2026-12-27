/** What a notification shows about its sprint. */
export interface SprintRef {
  id: string;
  number: number;
  name: string;
}

/** The numbers and current names of sprints. */
export abstract class SprintRefs {
  abstract findByIds(organizationId: string, ids: readonly string[]): Promise<SprintRef[]>;
}
