import { describe, expect, it } from 'vitest';
import { SprintPulseReading, SprintPulseZones } from '../../domain/sprint-pulse-reading.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { FakeSprintIssues } from '../../testing/fake-sprint-issues.js';
import { FakeSprintPulse } from '../../testing/fake-sprint-pulse.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { InMemoryVisibleProjects } from '../../testing/in-memory-visible-projects.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { SprintIssuesGateway } from '../sprint-issues-gateway.js';
import { SprintPulseGateway } from '../sprint-pulse-gateway.js';
import { GetActiveSprintCardsUseCase } from './get-active-sprint-cards.use-case.js';

const setup = () => {
  const projects = new InMemoryVisibleProjects();
  const sprints = new InMemorySprintRepository();
  const issues = new FakeSprintIssues();
  const gateway = new SprintIssuesGateway();
  gateway.bind(issues);
  const pulse = new FakeSprintPulse();
  const pulseGateway = new SprintPulseGateway();
  pulseGateway.bind(pulse);
  const useCase = new GetActiveSprintCardsUseCase(projects, sprints, gateway, pulseGateway);
  const cards = () => useCase.execute({ organizationId: 'org-1', membershipId: 'anna' });
  return { projects, sprints, issues, pulse, cards };
};

const project = (key: string) => ({ id: key, key, name: `Project ${key}` });

const activeSprint = (projectId: string, number = 1) =>
  aSprint({
    id: `${projectId}-${number}`,
    projectId,
    number,
    status: SprintStatuses.Active,
  });

describe('GetActiveSprintCardsUseCase', () => {
  it('returns the active sprints of two projects with their projects and progress', async () => {
    const s = setup();
    s.projects.setList('org-1', 'anna', [project('TKT'), project('WEB')]);
    await s.sprints.add(activeSprint('TKT'));
    await s.sprints.add(activeSprint('WEB', 4));
    s.issues.progressOf('TKT-1', [
      { storyPoints: 5, done: true },
      { storyPoints: 3, done: false },
      { storyPoints: null, done: false },
    ]);

    const cards = await s.cards();

    expect(cards.map((card) => [card.project, card.sprint.number])).toEqual([
      [{ key: 'TKT', name: 'Project TKT' }, 1],
      [{ key: 'WEB', name: 'Project WEB' }, 4],
    ]);
    expect(cards[0]?.progress).toMatchObject({
      issues: 3,
      doneIssues: 1,
      points: 8,
      donePoints: 5,
    });
    expect(cards[1]?.progress).toMatchObject({ issues: 0, points: 0 });
  });

  it('orders the sprints as the project list and not as they were created', async () => {
    const s = setup();
    s.projects.setList('org-1', 'anna', [project('BBB'), project('AAA'), project('CCC')]);
    for (const key of ['AAA', 'BBB', 'CCC']) {
      await s.sprints.add(activeSprint(key));
    }

    expect((await s.cards()).map((card) => card.project.key)).toEqual(['BBB', 'AAA', 'CCC']);
  });

  it('returns nothing for a project with a completed and a planned sprint only', async () => {
    const s = setup();
    s.projects.setList('org-1', 'anna', [project('TKT')]);
    await s.sprints.add(aSprint({ projectId: 'TKT', number: 1, status: SprintStatuses.Completed }));
    await s.sprints.add(aSprint({ projectId: 'TKT', number: 2, status: SprintStatuses.Planned }));

    expect(await s.cards()).toEqual([]);
  });

  it('leaves out the sprint of a project that the member does not see, such as an archived one', async () => {
    const s = setup();
    s.projects.setList('org-1', 'anna', [project('TKT')]);
    await s.sprints.add(activeSprint('TKT'));
    await s.sprints.add(activeSprint('OLD'));

    expect((await s.cards()).map((card) => card.project.key)).toEqual(['TKT']);
  });

  it('takes the saved Pulse of all cards with one call', async () => {
    const s = setup();
    s.projects.setList('org-1', 'anna', [project('TKT'), project('WEB')]);
    await s.sprints.add(activeSprint('TKT'));
    await s.sprints.add(activeSprint('WEB', 4));
    s.pulse.readingOf('TKT-1', SprintPulseReading.of(79, SprintPulseZones.Skip));

    const cards = await s.cards();

    expect(cards.map((card) => [card.pulse.score, card.pulse.zone])).toEqual([
      [79, 'skip'],
      [100, 'steady'],
    ]);
    expect(s.pulse.requests).toEqual([]);
    expect(s.pulse.currentRequests).toEqual([
      {
        organizationId: 'org-1',
        sprints: [
          { sprintId: 'TKT-1', projectId: 'TKT', projectKey: 'TKT' },
          { sprintId: 'WEB-4', projectId: 'WEB', projectKey: 'WEB' },
        ],
      },
    ]);
  });

  it('has no card for a sprint that was completed between the reads', async () => {
    const s = setup();
    s.projects.setList('org-1', 'anna', [project('TKT'), project('WEB')]);
    await s.sprints.add(activeSprint('TKT'));
    await s.sprints.add(activeSprint('WEB', 4));
    s.pulse.readingOf('TKT-1', null);

    expect((await s.cards()).map((card) => card.project.key)).toEqual(['WEB']);
  });

  it('returns nothing for an organization without projects', async () => {
    const s = setup();

    expect(await s.cards()).toEqual([]);
  });
});
