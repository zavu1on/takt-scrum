import type { Label } from '../../domain/label.js';

/** Storage of labels. */
export abstract class LabelRepository {
  /** @throws LabelNameTakenError when the project already has a label with this name, compared without case */
  abstract add(label: Label): Promise<void>;

  /** @returns the labels of the project ordered by name without regard to case */
  abstract listInProject(projectId: string): Promise<Label[]>;

  /** @returns those of the given labels that belong to the project, in no fixed order */
  abstract findInProject(projectId: string, labelIds: readonly string[]): Promise<Label[]>;

  /** @returns the number of labels of the project */
  abstract countAll(projectId: string): Promise<number>;
}
