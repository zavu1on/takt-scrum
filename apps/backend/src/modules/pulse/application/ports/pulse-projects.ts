/** Projects of the projects context. */
export abstract class PulseProjects {
  /** @returns the keys of the listed projects by project id; an archived project is left out */
  abstract keys(projectIds: readonly string[]): Promise<Map<string, string>>;
}
