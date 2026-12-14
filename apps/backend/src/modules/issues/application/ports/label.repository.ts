import type { Label } from '../../domain/label.js';

/** Storage of labels. */
export abstract class LabelRepository {
  /** @throws LabelNameTakenError when the project already has a label with this name, compared without case */
  abstract add(label: Label): Promise<void>;

  /** @returns the labels of the project ordered by name without regard to case */
  abstract listInProject(projectId: string): Promise<Label[]>;

  /** @returns how many of the given label ids belong to the project */
  abstract countInProject(projectId: string, labelIds: readonly string[]): Promise<number>;

  /** @returns the number of labels of the project */
  abstract countAll(projectId: string): Promise<number>;
}
