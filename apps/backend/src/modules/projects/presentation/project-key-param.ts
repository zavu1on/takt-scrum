import { ProjectKey } from '../domain/project-key.js';
import { InvalidProjectKeyError, ProjectNotFoundError } from '../domain/projects.errors.js';

/**
 * Reads the project key of an address.
 * @returns the key as a string
 * @throws ProjectNotFoundError when the text is not a valid key: such a project cannot exist
 */
export function parseProjectKeyParam(param: string): string {
  try {
    return ProjectKey.create(param).value;
  } catch (error) {
    if (error instanceof InvalidProjectKeyError) {
      throw new ProjectNotFoundError(`Project not found: ${param}`);
    }
    throw error;
  }
}
