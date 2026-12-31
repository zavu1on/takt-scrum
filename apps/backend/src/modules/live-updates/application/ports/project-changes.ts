/** What changed in a project. A new kind of message is added here and in the contract. */
export enum ProjectChangeKinds {
  Board = 'board',
  Retro = 'retro',
}

export interface ProjectChange {
  projectId: string;
  kind: ProjectChangeKinds;
}

/** One open stream of a project. */
export interface ProjectSubscriber {
  changed(kind: ProjectChangeKinds): void;
  /** No more changes will come. */
  ended(): void;
}

/** Tells the open streams of a project that its data changed. */
export abstract class ProjectChanges {
  /** Does not wait for the subscribers, and a failing subscriber does not fail the call. */
  abstract announce(change: ProjectChange): void;

  /** @returns a function that removes the subscription */
  abstract subscribe(projectId: string, subscriber: ProjectSubscriber): () => void;

  /** Ends every subscription. A later subscription ends at once. */
  abstract endAll(): void;
}
