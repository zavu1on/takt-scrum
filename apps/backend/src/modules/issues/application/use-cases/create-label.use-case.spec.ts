import { beforeEach, describe, expect, it } from 'vitest';
import { LabelNameTakenError } from '../../domain/issues.errors.js';
import { InMemoryLabelRepository } from '../../testing/in-memory-label.repository.js';
import { CreateLabelUseCase } from './create-label.use-case.js';
import { ListLabelsUseCase } from './list-labels.use-case.js';

describe('CreateLabelUseCase', () => {
  let labels: InMemoryLabelRepository;
  let createLabel: CreateLabelUseCase;
  let listLabels: ListLabelsUseCase;

  beforeEach(() => {
    labels = new InMemoryLabelRepository();
    createLabel = new CreateLabelUseCase(labels);
    listLabels = new ListLabelsUseCase(labels);
  });

  const create = (name: string, projectId = 'project-1') =>
    createLabel.execute({ organizationId: 'org-1', projectId, name });

  it('gives the first label of a project the first color of the palette', async () => {
    const label = await create('  backend  ');

    expect(label.name.value).toBe('backend');
    expect(label.color).toBe('violet');
  });

  it('gives the ninth label the first color again', async () => {
    for (let i = 1; i <= 8; i += 1) await create(`label ${i}`);

    const ninth = await create('label 9');

    expect(ninth.color).toBe('violet');
  });

  it('counts the labels of each project on its own', async () => {
    await create('one');
    await create('two');

    const other = await create('one', 'project-2');

    expect(other.color).toBe('violet');
  });

  it('refuses a name that the project already has, compared without case', async () => {
    await create('Backend');

    await expect(create(' backend ')).rejects.toBeInstanceOf(LabelNameTakenError);
  });

  it('lists the labels of the project ordered by name', async () => {
    await create('beta');
    await create('Alpha');
    await create('other', 'project-2');

    const listed = await listLabels.execute({ projectId: 'project-1' });

    expect(listed.map((label) => label.name.value)).toEqual(['Alpha', 'beta']);
  });
});
