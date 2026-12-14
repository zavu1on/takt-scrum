import { LabelRepository } from '../application/ports/label.repository.js';
import { LabelNameTakenError } from '../domain/issues.errors.js';
import type { Label } from '../domain/label.js';

/** Fake of the label repository port for unit tests. */
export class InMemoryLabelRepository extends LabelRepository {
  private readonly stored: Label[] = [];

  add(label: Label): Promise<void> {
    const taken = this.stored.some(
      (other) => other.projectId === label.projectId && other.name.key === label.name.key,
    );
    if (taken) {
      return Promise.reject(
        new LabelNameTakenError('The project already has a label with this name'),
      );
    }
    this.stored.push(label);
    return Promise.resolve();
  }

  listInProject(projectId: string): Promise<Label[]> {
    return Promise.resolve(
      this.stored
        .filter((label) => label.projectId === projectId)
        .toSorted((a, b) => (a.name.key < b.name.key ? -1 : a.name.key > b.name.key ? 1 : 0)),
    );
  }

  countInProject(projectId: string, labelIds: readonly string[]): Promise<number> {
    return Promise.resolve(
      this.stored.filter((label) => label.projectId === projectId && labelIds.includes(label.id))
        .length,
    );
  }

  countAll(projectId: string): Promise<number> {
    return Promise.resolve(this.stored.filter((label) => label.projectId === projectId).length);
  }
}
