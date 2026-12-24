import { describe, expect, it } from 'vitest';
import {
  checkInDraftResponseSchema,
  createCheckInRequestSchema,
  myCheckInResponseSchema,
  todayCheckInsResponseSchema,
} from '../index.js';

const request = {
  doneText: 'Сверстал форму входа',
  planText: 'Подключить восстановление пароля',
  blockersText: 'Жду доступ к почтовому серверу',
  confidence: 4,
};

describe('createCheckInRequestSchema', () => {
  it('accepts a check-in with blockers', () => {
    expect(createCheckInRequestSchema.safeParse(request).data).toEqual(request);
  });

  it('accepts a check-in without blockers', () => {
    const body = { ...request, blockersText: null };
    expect(createCheckInRequestSchema.safeParse(body).data).toEqual(body);
  });

  it('accepts texts of 2000 characters', () => {
    const text = 'a'.repeat(2000);
    const body = { ...request, doneText: text, planText: text, blockersText: text };
    expect(createCheckInRequestSchema.safeParse(body).data).toEqual(body);
  });

  it('trims the texts', () => {
    const body = { ...request, doneText: '  done \n', planText: '\tplan ', blockersText: ' wait ' };
    expect(createCheckInRequestSchema.safeParse(body).data).toEqual({
      ...request,
      doneText: 'done',
      planText: 'plan',
      blockersText: 'wait',
    });
  });

  it.each(['doneText', 'planText', 'blockersText'])('rejects an empty %s', (field) => {
    expect(createCheckInRequestSchema.safeParse({ ...request, [field]: '' }).success).toBe(false);
  });

  it.each(['doneText', 'planText', 'blockersText'])('rejects a %s of spaces only', (field) => {
    expect(createCheckInRequestSchema.safeParse({ ...request, [field]: '   ' }).success).toBe(
      false,
    );
  });

  it.each(['doneText', 'planText', 'blockersText'])('rejects a %s of 2001 characters', (field) => {
    const body = { ...request, [field]: 'a'.repeat(2001) };
    expect(createCheckInRequestSchema.safeParse(body).success).toBe(false);
  });

  it.each(['doneText', 'planText', 'blockersText', 'confidence'])(
    'rejects a check-in without %s',
    (field) => {
      const body: Record<string, unknown> = { ...request };
      delete body[field];
      expect(createCheckInRequestSchema.safeParse(body).success).toBe(false);
    },
  );

  it.each([1, 2, 3, 4, 5])('accepts the confidence %s', (confidence) => {
    const body = { ...request, confidence };
    expect(createCheckInRequestSchema.safeParse(body).data).toEqual(body);
  });

  it.each([0, 6, 3.5, null])('rejects the confidence %s', (confidence) => {
    expect(createCheckInRequestSchema.safeParse({ ...request, confidence }).success).toBe(false);
  });

  it('rejects an unknown field', () => {
    const body = { ...request, date: '2027-01-11' };
    expect(createCheckInRequestSchema.safeParse(body).success).toBe(false);
  });
});

const checkIn = {
  id: '0190a1b2-0000-7000-8000-000000000001',
  sprintId: '0190a1b2-0000-7000-8000-000000000002',
  date: '2027-01-11',
  ...request,
};

describe('myCheckInResponseSchema', () => {
  it('accepts a response that allows sending and has no check-in', () => {
    const response = { canCheckIn: true, checkIn: null };
    expect(myCheckInResponseSchema.safeParse(response).data).toEqual(response);
  });

  it.each([checkIn, { ...checkIn, blockersText: null }])(
    'accepts a response with the sent check-in %o',
    (sent) => {
      const response = { canCheckIn: false, checkIn: sent };
      expect(myCheckInResponseSchema.safeParse(response).data).toEqual(response);
    },
  );

  it.each(['canCheckIn', 'checkIn'])('rejects a response without %s', (field) => {
    const response: Record<string, unknown> = { canCheckIn: false, checkIn };
    delete response[field];
    expect(myCheckInResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    { id: 'tkt' },
    { sprintId: 'tkt' },
    { date: '2027-01-11T07:00:00Z' },
    { confidence: 6 },
    { doneText: null },
  ])('rejects a check-in with %o', (override) => {
    const response = { canCheckIn: false, checkIn: { ...checkIn, ...override } };
    expect(myCheckInResponseSchema.safeParse(response).success).toBe(false);
  });
});

describe('checkInDraftResponseSchema', () => {
  const started = { key: 'TKT-2', title: 'Восстановление пароля', status: 'in_progress' };
  const closed = { key: 'TKT-1', title: 'Форма входа', status: 'done' };

  it('accepts the moved and closed issues in their order', () => {
    const response = { issues: [started, closed] };
    expect(checkInDraftResponseSchema.safeParse(response).data).toEqual(response);
  });

  it('accepts an empty list', () => {
    expect(checkInDraftResponseSchema.safeParse({ issues: [] }).data).toEqual({ issues: [] });
  });

  it('rejects an unknown issue status', () => {
    const response = { issues: [{ ...started, status: 'cancelled' }] };
    expect(checkInDraftResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each(['key', 'title', 'status'])('rejects an issue without %s', (field) => {
    const issue: Record<string, unknown> = { ...started };
    delete issue[field];
    expect(checkInDraftResponseSchema.safeParse({ issues: [issue] }).success).toBe(false);
  });

  it('rejects a response without issues', () => {
    expect(checkInDraftResponseSchema.safeParse({}).success).toBe(false);
  });
});

describe('todayCheckInsResponseSchema', () => {
  const sent = { sprintId: '0190a1b2-0000-7000-8000-000000000002', state: 'sent' };
  const available = { sprintId: '0190a1b2-0000-7000-8000-000000000003', state: 'available' };

  it('accepts a sent and an available sprint', () => {
    const response = { sprints: [sent, available] };
    expect(todayCheckInsResponseSchema.safeParse(response).data).toEqual(response);
  });

  it('accepts an empty list', () => {
    expect(todayCheckInsResponseSchema.safeParse({ sprints: [] }).data).toEqual({ sprints: [] });
  });

  it.each([{ state: 'missed' }, { sprintId: 'tkt' }])('rejects a sprint with %o', (override) => {
    const response = { sprints: [{ ...sent, ...override }] };
    expect(todayCheckInsResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each(['sprintId', 'state'])('rejects a sprint without %s', (field) => {
    const sprint: Record<string, unknown> = { ...sent };
    delete sprint[field];
    expect(todayCheckInsResponseSchema.safeParse({ sprints: [sprint] }).success).toBe(false);
  });

  it('rejects a response without sprints', () => {
    expect(todayCheckInsResponseSchema.safeParse({}).success).toBe(false);
  });
});
