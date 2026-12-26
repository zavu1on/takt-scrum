import { describe, expect, it } from 'vitest';
import { SprintPulseReading, SprintPulseZones } from '../domain/sprint-pulse-reading.js';
import { FakeSprintPulse } from '../testing/fake-sprint-pulse.js';
import { SprintPulseGateway } from './sprint-pulse-gateway.js';

const request = {
  organizationId: 'org-1',
  sprints: [{ sprintId: 'sprint-1', projectId: 'project-1', projectKey: 'TKT' }],
};

describe('SprintPulseGateway', () => {
  it('fails when no source is bound', async () => {
    const gateway = new SprintPulseGateway();

    await expect(gateway.measure(request)).rejects.toThrow('No sprint Pulse source');
  });

  it('passes the call to the bound source', async () => {
    const source = new FakeSprintPulse();
    source.readingOf('sprint-1', SprintPulseReading.of(76, SprintPulseZones.Skip));
    const gateway = new SprintPulseGateway();
    gateway.bind(source);

    const pulses = await gateway.measure(request);

    expect(pulses.get('sprint-1')).toMatchObject({ score: 76, zone: 'skip' });
    expect(source.requests).toEqual([request]);
  });

  it('passes a read of the current Pulse to the bound source', async () => {
    const source = new FakeSprintPulse();
    const gateway = new SprintPulseGateway();
    gateway.bind(source);

    await gateway.current(request);

    expect(source.currentRequests).toEqual([request]);
    expect(source.requests).toEqual([]);
  });
});
