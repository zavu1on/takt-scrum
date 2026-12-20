import { ProjectCreationSettings } from '../application/ports/project-creation-settings.js';

/** Fake of the settings port: the flag is the same for every organization. */
export class FakeProjectCreationSettings extends ProjectCreationSettings {
  constructor(private flag = true) {
    super();
  }

  setMembersCanCreateProjects(value: boolean): void {
    this.flag = value;
  }

  membersCanCreateProjects(): Promise<boolean> {
    return Promise.resolve(this.flag);
  }
}
