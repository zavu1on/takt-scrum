/** A demo user by the first part of the email address. */
export type Person = 'oleg' | 'anya' | 'dmitry' | 'ilya' | 'mark';

export interface DemoStory {
  projects: readonly DemoProject[];
}

export interface DemoProject {
  key: string;
  name: string;
  description: string | null;
  /** From the oldest to the newest. The last one is active, the ones before it are completed. */
  sprints?: readonly DemoSprint[];
  labels?: readonly string[];
  epics?: readonly string[];
  /** Estimated issues that wait in the backlog. */
  backlog?: readonly { title: string; points: number }[];
  /** What an issue of a sprint or of the backlog says about itself, by its title. */
  details?: Readonly<Record<string, DemoDetails>>;
}

export interface DemoDetails {
  /** One of the epics of the project. */
  epic?: string;
  /** Some of the labels of the project. */
  labels?: readonly string[];
  /** A bug is marked; everything else is a task. */
  bug?: boolean;
  /** The paragraphs of the description. */
  description?: readonly string[];
}

export interface DemoComment {
  day: number;
  by: Person;
  text: string;
  /** Named at the start of the comment. */
  mention?: Person;
}

export interface DemoSprint {
  name: string;
  goal: string;
  /**
   * One string for each working day that has passed: the confidence of each user as a digit, in
   * the order of `DEMO_USERS`.
   */
  confidence: readonly string[];
  issues: readonly DemoSprintIssue[];
  /** The cards of the retro board of a completed sprint. */
  retro?: readonly DemoRetroCard[];
}

export interface DemoRetroCard {
  column: 'went_well' | 'went_wrong' | 'try_next';
  by: Person;
  text: string;
}

/**
 * What happens to an issue in a sprint. Every day is a working day of the sprint, counted from 1.
 * The title names the issue, so it is unique in its project.
 */
export interface DemoSprintIssue {
  title: string;
  by: Person;
  /** Left out for an issue that came over from the previous sprint. */
  points?: number;
  /** The day the issue joined the sprint, when it was added after the start. */
  added?: number;
  /** The day the work started. */
  start?: number;
  review?: number;
  done?: number;
  /** The check-in of this day names the issue as blocked. `until` is the day the block ends. */
  blocked?: { day: number; reason: string; until?: number };
  comments?: readonly DemoComment[];
}
