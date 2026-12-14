import { LabelColor, type LabelColorName } from './label-colors.js';
import { LabelName } from './label-name.js';

export interface LabelState {
  id: string;
  organizationId: string;
  projectId: string;
  name: LabelName;
  color: LabelColor;
}

export interface CreateLabelInput {
  id: string;
  organizationId: string;
  projectId: string;
  name: string;
  /** Number of labels the project already has; it picks the color. */
  existingCount: number;
}

/** A label of a project. Its color is chosen once, in a circle of the palette. */
export class Label {
  private constructor(private readonly state: LabelState) {}

  /** @throws InvalidLabelNameError when the name is empty or longer than 30 characters */
  static create(input: CreateLabelInput): Label {
    return new Label({
      id: input.id,
      organizationId: input.organizationId,
      projectId: input.projectId,
      name: LabelName.of(input.name),
      color: LabelColor.forOrdinal(input.existingCount),
    });
  }

  /** Rebuilds a stored label without checks. */
  static restore(state: LabelState): Label {
    return new Label(state);
  }

  get id(): string {
    return this.state.id;
  }
  get organizationId(): string {
    return this.state.organizationId;
  }
  get projectId(): string {
    return this.state.projectId;
  }
  get name(): LabelName {
    return this.state.name;
  }
  get color(): LabelColorName {
    return this.state.color.value;
  }
}
