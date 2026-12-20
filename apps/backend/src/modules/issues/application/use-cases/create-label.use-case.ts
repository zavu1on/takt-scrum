import { Injectable } from '@nestjs/common';
import { newId } from '../../../../shared/domain/id.js';
import { Label } from '../../domain/label.js';
import { LabelRepository } from '../ports/label.repository.js';

export interface CreateLabelCommand {
  organizationId: string;
  projectId: string;
  name: string;
}

/** Adds a label to a project. The color depends on how many labels the project has. */
@Injectable()
export class CreateLabelUseCase {
  constructor(private readonly labels: LabelRepository) {}

  /**
   * @throws InvalidLabelNameError when the name is empty or longer than 30 characters
   * @throws LabelNameTakenError when the project has a label with this name, compared without case
   */
  async execute(command: CreateLabelCommand): Promise<Label> {
    const label = Label.create({
      id: newId(),
      organizationId: command.organizationId,
      projectId: command.projectId,
      name: command.name,
      existingCount: await this.labels.countAll(command.projectId),
    });
    await this.labels.add(label);
    return label;
  }
}
