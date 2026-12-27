import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { InMemoryNotificationRepository } from '../../testing/in-memory-notification.repository.js';
import { RecordArrhythmiaUseCase } from './record-arrhythmia.use-case.js';

describe('RecordArrhythmiaUseCase', () => {
  const arrhythmiaOn = (day: string, sprintId = 'sprint-1') => ({
    organizationId: 'org-1',
    projectId: 'project-1',
    sprintId,
    day: CalendarDate.parse(day),
    score: 35,
    occurredAt: new Date(`${day}T09:00:00Z`),
  });

  it('keeps one notification of a person for a sprint and a day', async () => {
    const notifications = new InMemoryNotificationRepository();
    const useCase = new RecordArrhythmiaUseCase(notifications, {
      listForShare: () => Promise.resolve([{ userId: 'anna', role: 'lead', scrumRole: null }]),
    });

    await useCase.execute(arrhythmiaOn('2027-01-11'));
    await useCase.execute(arrhythmiaOn('2027-01-11'));
    await useCase.execute(arrhythmiaOn('2027-01-12'));
    await useCase.execute(arrhythmiaOn('2027-01-11', 'sprint-2'));

    const stored = await notifications.latest(
      { userId: 'anna', organizationId: 'org-1', projectIds: ['project-1'] },
      10,
    );
    expect(stored.map((item) => `${item.entityId} ${item.day!.toString()}`).sort()).toEqual([
      'sprint-1 2027-01-11',
      'sprint-1 2027-01-12',
      'sprint-2 2027-01-11',
    ]);
  });
});
