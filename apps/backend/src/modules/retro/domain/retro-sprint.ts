import { RetroSprintNotCompletedError } from './retro.errors.js';

/** The sprint as the retro sees it: its name and whether it is completed. */
export class RetroSprint {
  constructor(
    readonly id: string,
    readonly number: number,
    readonly name: string,
    private readonly isCompleted: boolean,
  ) {}

  /** @throws RetroSprintNotCompletedError when the sprint is planned or active */
  assertCompleted(): void {
    if (!this.isCompleted) {
      throw new RetroSprintNotCompletedError('The retro opens when the sprint is completed');
    }
  }
}
