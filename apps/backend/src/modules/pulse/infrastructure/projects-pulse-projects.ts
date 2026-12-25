import { Injectable } from '@nestjs/common';
import { ListProjectKeysUseCase } from '../../projects/application/use-cases/list-project-keys.use-case.js';
import { PulseProjects } from '../application/ports/pulse-projects.js';

/** Reads the keys of projects through the projects context. */
@Injectable()
export class ProjectsPulseProjects extends PulseProjects {
  constructor(private readonly listKeys: ListProjectKeysUseCase) {
    super();
  }

  async keys(projectIds: readonly string[]): Promise<Map<string, string>> {
    const projects = await this.listKeys.execute({ projectIds });
    return new Map(projects.map(({ id, key }) => [id, key]));
  }
}
