import { Injectable } from '@nestjs/common';
import { ProjectKey } from '../../domain/project-key.js';
import { ProjectRepository } from '../ports/project.repository.js';

const MAX_KEY_LENGTH = 6;

export interface CheckProjectKeyAvailabilityCommand {
  organizationId: string;
  key: string;
}

export interface ProjectKeyAvailability {
  key: string;
  available: boolean;
  suggestion: string | null;
}

/** Tells whether a project key is free in the organization and suggests another one when it is not. */
@Injectable()
export class CheckProjectKeyAvailabilityUseCase {
  constructor(private readonly projects: ProjectRepository) {}

  /** @throws InvalidProjectKeyError when the key breaks the format */
  async execute(command: CheckProjectKeyAvailabilityCommand): Promise<ProjectKeyAvailability> {
    const key = ProjectKey.create(command.key);
    if ((await this.projects.findByKey(command.organizationId, key.value)) === null) {
      return { key: key.value, available: true, suggestion: null };
    }

    // A key of six letters changes its last letter, so only its first five letters matter.
    const prefix = key.value.length === MAX_KEY_LENGTH ? key.value.slice(0, -1) : key.value;
    const taken = await this.projects.takenKeysStartingWith(command.organizationId, prefix);
    const suggestion = key.suggestNext(new Set(taken));
    return { key: key.value, available: false, suggestion: suggestion?.value ?? null };
  }
}
