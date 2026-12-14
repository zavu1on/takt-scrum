import { Injectable } from '@nestjs/common';
import type { Label } from '../../domain/label.js';
import { LabelRepository } from '../ports/label.repository.js';

export interface ListLabelsCommand {
  projectId: string;
}

/** Lists the labels of a project. */
@Injectable()
export class ListLabelsUseCase {
  constructor(private readonly labels: LabelRepository) {}

  /** @returns the labels ordered by name without regard to case */
  execute(command: ListLabelsCommand): Promise<Label[]> {
    return this.labels.listInProject(command.projectId);
  }
}
