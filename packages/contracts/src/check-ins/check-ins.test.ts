import { describe, expect, it } from 'vitest';
import {
  checkInDigestResponseSchema,
  checkInDraftResponseSchema,
  checkInErrorCodeSchema,
  checkInIssuesUnavailableDetailsSchema,
  checkInSchema,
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

const issueIds = (count: number) =>
  Array.from(
    { length: count },
    (_, index) => `0190a1b2-0000-7000-8000-0000000001${String(index).padStart(2, '0')}`,
  );

describe('createCheckInRequestSchema', () => {
  it('accepts a check-in with blockers', () => {
    expect(createCheckInRequestSchema.safeParse(request).data).toEqual({
      ...request,
      linkedIssueIds: [],
    });
  });

  it('accepts a check-in without blockers', () => {
    const body = { ...request, blockersText: null };
    expect(createCheckInRequestSchema.safeParse(body).data).toEqual({
      ...body,
      linkedIssueIds: [],
    });
  });

  it('accepts texts of 2000 characters', () => {
    const text = 'a'.repeat(2000);
    const body = { ...request, doneText: text, planText: text, blockersText: text };
    expect(createCheckInRequestSchema.safeParse(body).data).toEqual({
      ...body,
      linkedIssueIds: [],
    });
  });

  it('trims the texts', () => {
    const body = { ...request, doneText: '  done \n', planText: '\tplan ', blockersText: ' wait ' };
    expect(createCheckInRequestSchema.safeParse(body).data).toEqual({
      ...request,
      doneText: 'done',
      planText: 'plan',
      blockersText: 'wait',
      linkedIssueIds: [],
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
    expect(createCheckInRequestSchema.safeParse(body).data).toEqual({
      ...body,
      linkedIssueIds: [],
    });
  });

  it.each([0, 6, 3.5, null])('rejects the confidence %s', (confidence) => {
    expect(createCheckInRequestSchema.safeParse({ ...request, confidence }).success).toBe(false);
  });

  it('rejects an unknown field', () => {
    const body = { ...request, date: '2027-01-11' };
    expect(createCheckInRequestSchema.safeParse(body).success).toBe(false);
  });

  it('accepts 10 linked issues in their order', () => {
    const body = { ...request, linkedIssueIds: issueIds(10).toReversed() };
    expect(createCheckInRequestSchema.safeParse(body).data).toEqual(body);
  });

  it('gives an empty list of linked issues to a request without the field', () => {
    expect(createCheckInRequestSchema.safeParse(request).data?.linkedIssueIds).toEqual([]);
  });

  it('rejects 11 linked issues', () => {
    const body = { ...request, linkedIssueIds: issueIds(11) };
    expect(createCheckInRequestSchema.safeParse(body).success).toBe(false);
  });

  it('rejects a linked issue that is not a UUID', () => {
    const body = { ...request, linkedIssueIds: ['TKT-1'] };
    const result = createCheckInRequestSchema.safeParse(body);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['linkedIssueIds', 0]]);
  });

  it.each([
    ['as it is', issueIds(1)[0]],
    ['in another letter case', issueIds(1)[0]?.toUpperCase()],
  ])('rejects an issue named twice %s', (_, repeated) => {
    const body = { ...request, linkedIssueIds: [...issueIds(1), repeated] };
    expect(createCheckInRequestSchema.safeParse(body).success).toBe(false);
  });

  it.each([null, 'a'.repeat(501)])('rejects blockers %o when an issue is named', (blockersText) => {
    const body = { ...request, blockersText, linkedIssueIds: issueIds(1) };
    const result = createCheckInRequestSchema.safeParse(body);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['blockersText']]);
  });

  it('rejects blockers of spaces only when an issue is named', () => {
    const body = { ...request, blockersText: '   ', linkedIssueIds: issueIds(1) };
    expect(createCheckInRequestSchema.safeParse(body).success).toBe(false);
  });

  it('rejects a missing blockers text when an issue is named', () => {
    const { blockersText: _, ...rest } = request;
    const body = { ...rest, linkedIssueIds: issueIds(1) };
    expect(createCheckInRequestSchema.safeParse(body).success).toBe(false);
  });

  it('accepts a reason of 500 characters when an issue is named', () => {
    const body = { ...request, blockersText: 'a'.repeat(500), linkedIssueIds: issueIds(1) };
    expect(createCheckInRequestSchema.safeParse(body).data).toEqual(body);
  });
});

const checkIn = {
  id: '0190a1b2-0000-7000-8000-000000000001',
  sprintId: '0190a1b2-0000-7000-8000-000000000002',
  date: '2027-01-11',
  ...request,
  linkedIssues: [],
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

describe('checkInSchema', () => {
  const linkedIssues = [
    { id: '0190a1b2-0000-7000-8000-000000000102', key: 'TKT-2', title: 'Восстановление пароля' },
    { id: '0190a1b2-0000-7000-8000-000000000101', key: 'TKT-1', title: 'Вход по паролю' },
  ];

  it.each([{ linked: linkedIssues }, { linked: [] }])(
    'accepts a check-in with the linked issues $linked in their order',
    ({ linked }) => {
      const sent = { ...checkIn, linkedIssues: linked };
      expect(checkInSchema.safeParse(sent).data).toEqual(sent);
    },
  );

  it('rejects a check-in without linkedIssues', () => {
    const { linkedIssues: _, ...sent } = { ...checkIn, linkedIssues };
    expect(checkInSchema.safeParse(sent).success).toBe(false);
  });
});

describe('checkInErrorCodeSchema', () => {
  it('accepts the code of unavailable issues', () => {
    expect(checkInErrorCodeSchema.safeParse('CHECK_IN_ISSUES_UNAVAILABLE').success).toBe(true);
  });
});

describe('checkInIssuesUnavailableDetailsSchema', () => {
  it('accepts the ids of all unavailable issues', () => {
    const details = {
      issueIds: ['0190a1b2-0000-7000-8000-000000000102', '0190a1b2-0000-7000-8000-000000000103'],
    };
    expect(checkInIssuesUnavailableDetailsSchema.safeParse(details).data).toEqual(details);
  });

  it.each([{}, { issueIds: [] }, { issueIds: ['TKT-2'] }])('rejects the details %o', (details) => {
    expect(checkInIssuesUnavailableDetailsSchema.safeParse(details).success).toBe(false);
  });
});

const digestEntry = (id: string, name: string | null, confidence: number) => ({
  author: name === null ? null : { userId: `user-${name}`, name, avatarUrl: null },
  checkIn: {
    id,
    sprintId: '0190a1b2-0000-7000-8000-000000000001',
    date: '2027-01-11',
    doneText: 'Сверстал форму входа',
    planText: 'Подключить восстановление пароля',
    blockersText: null,
    confidence,
    linkedIssues: [],
  },
});

const workingDayDigest = {
  date: '2027-01-11',
  isWorkingDay: true,
  checkIns: [
    digestEntry('0190a1b2-0000-7000-8000-000000000201', 'Борис', 5),
    digestEntry('0190a1b2-0000-7000-8000-000000000202', null, 4),
  ],
  missing: [{ userId: 'user-vera', name: 'Вера', avatarUrl: 'https://example.com/vera.png' }],
  averageConfidence: 13 / 3,
  trend: [
    { date: '2027-01-07', averageConfidence: 4.5 },
    { date: '2027-01-08', averageConfidence: null },
    { date: '2027-01-11', averageConfidence: 3 },
  ],
};

describe('checkInDigestResponseSchema', () => {
  it('accepts the digest of a working day', () => {
    expect(checkInDigestResponseSchema.safeParse(workingDayDigest).data).toEqual(workingDayDigest);
  });

  it('accepts the digest of a non-working day with empty lists', () => {
    const digest = {
      date: '2027-01-10',
      isWorkingDay: false,
      checkIns: [],
      missing: [],
      averageConfidence: null,
      trend: [{ date: '2027-01-08', averageConfidence: 4 }],
    };
    expect(checkInDigestResponseSchema.safeParse(digest).data).toEqual(digest);
  });

  it.each([0.9, 5.1])('rejects the average confidence %d of today and of a trend day', (level) => {
    const today = { ...workingDayDigest, averageConfidence: level };
    const trend = {
      ...workingDayDigest,
      trend: [{ date: '2027-01-11', averageConfidence: level }],
    };
    expect(checkInDigestResponseSchema.safeParse(today).success).toBe(false);
    expect(checkInDigestResponseSchema.safeParse(trend).success).toBe(false);
  });

  it.each(['11.01.2027', '2027-02-30'])(
    'rejects the date %s of today and of a trend day',
    (date) => {
      const today = { ...workingDayDigest, date };
      const trend = { ...workingDayDigest, trend: [{ date, averageConfidence: 4 }] };
      expect(checkInDigestResponseSchema.safeParse(today).success).toBe(false);
      expect(checkInDigestResponseSchema.safeParse(trend).success).toBe(false);
    },
  );

  it.each(['date', 'isWorkingDay', 'checkIns', 'missing', 'averageConfidence', 'trend'])(
    'rejects a response without %s',
    (field) => {
      const digest: Record<string, unknown> = { ...workingDayDigest };
      delete digest[field];
      expect(checkInDigestResponseSchema.safeParse(digest).success).toBe(false);
    },
  );

  it.each(['author', 'checkIn'])('rejects a digest entry without %s', (field) => {
    const entry: Record<string, unknown> = {
      ...digestEntry('0190a1b2-0000-7000-8000-000000000201', 'Борис', 5),
    };
    delete entry[field];
    const digest = { ...workingDayDigest, checkIns: [entry] };
    expect(checkInDigestResponseSchema.safeParse(digest).success).toBe(false);
  });

  it.each(['date', 'averageConfidence'])('rejects a trend day without %s', (field) => {
    const day: Record<string, unknown> = { date: '2027-01-11', averageConfidence: 3 };
    delete day[field];
    const digest = { ...workingDayDigest, trend: [day] };
    expect(checkInDigestResponseSchema.safeParse(digest).success).toBe(false);
  });
});
