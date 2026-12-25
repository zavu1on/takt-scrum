import { describe, expect, it } from 'vitest';
import { sprintPulseResponseSchema } from './pulse.js';

const healthyComponents = [
  { kind: 'pace', value: 1, weight: 0.35 },
  { kind: 'scope', value: 1, weight: 0.2 },
  { kind: 'flow', value: 1, weight: 0.2 },
  { kind: 'wip', value: 1, weight: 0.1 },
  { kind: 'confidence', value: 1, weight: 0.15 },
];

const emptyDay = (date: string) => ({ date, score: null, zone: null });

/** 11 January 2027 in a sprint from 4 to 15 January without weekends. */
const midSprint = {
  today: '2027-01-11',
  days: [
    { date: '2027-01-04', score: 100, zone: 'steady' },
    { date: '2027-01-05', score: 92, zone: 'steady' },
    { date: '2027-01-06', score: 84, zone: 'steady' },
    emptyDay('2027-01-07'),
    { date: '2027-01-08', score: 72, zone: 'skip' },
    { date: '2027-01-11', score: 79, zone: 'skip' },
    emptyDay('2027-01-12'),
    emptyDay('2027-01-13'),
    emptyDay('2027-01-14'),
    emptyDay('2027-01-15'),
  ],
};

const healthy = {
  score: 100,
  zone: 'steady',
  components: healthyComponents,
  reasons: [],
  cardiogram: midSprint,
};

const withFirstComponent = (changes: object) => {
  const [first, ...rest] = healthyComponents;
  return { ...healthy, components: [{ ...first, ...changes }, ...rest] };
};

const pace = { kind: 'pace', unit: 'points', lag: 0.15, size: 3 };

const scope = {
  kind: 'scope',
  unit: 'points',
  added: { size: 3, share: 0.15 },
  removed: { size: 5, share: 0.25 },
};

const flow = {
  kind: 'flow',
  quietDays: 2,
  issues: [
    { id: '0199a1b2-0000-7000-8000-000000000007', key: 'TKT-7', title: 'A', state: 'blocked' },
    { id: '0199a1b2-0000-7000-8000-000000000002', key: 'TKT-2', title: 'B', state: 'stale' },
    { id: '0199a1b2-0000-7000-8000-000000000010', key: 'TKT-10', title: 'C', state: 'stale' },
  ],
};

const wip = { kind: 'wip', people: 1, limit: 2 };

const confidence = { kind: 'confidence', average: 1 };

const participation = { kind: 'participation', authors: 1, participants: 5, days: 2 };

describe('sprintPulseResponseSchema', () => {
  it('accepts the pulse of a healthy sprint', () => {
    const result = sprintPulseResponseSchema.safeParse(healthy);

    expect(result.data).toEqual(healthy);
  });

  it.each(['steady', 'skip', 'arrhythmia'])('accepts the %s zone', (zone) => {
    expect(sprintPulseResponseSchema.safeParse({ ...healthy, score: 50, zone }).success).toBe(true);
  });

  it('rejects a score below 0', () => {
    expect(
      sprintPulseResponseSchema.safeParse({ ...healthy, score: -1, zone: 'steady' }).success,
    ).toBe(false);
  });

  it('rejects a score above 100', () => {
    expect(
      sprintPulseResponseSchema.safeParse({ ...healthy, score: 101, zone: 'steady' }).success,
    ).toBe(false);
  });

  it('rejects a score that is not a whole number', () => {
    expect(
      sprintPulseResponseSchema.safeParse({ ...healthy, score: 79.5, zone: 'steady' }).success,
    ).toBe(false);
  });

  it.each([0, 79])('accepts a score of %i', (score) => {
    expect(sprintPulseResponseSchema.safeParse({ ...healthy, score, zone: 'skip' }).success).toBe(
      true,
    );
  });

  it('rejects an unknown zone', () => {
    expect(
      sprintPulseResponseSchema.safeParse({ ...healthy, score: 50, zone: 'flatline' }).success,
    ).toBe(false);
  });

  it('rejects a response without a score', () => {
    expect(sprintPulseResponseSchema.safeParse({ ...healthy, score: undefined }).success).toBe(
      false,
    );
  });

  it('rejects a response without a zone', () => {
    expect(sprintPulseResponseSchema.safeParse({ ...healthy, zone: undefined }).success).toBe(
      false,
    );
  });

  it('accepts a component without data: value and weight are null', () => {
    // 11 January, 13 SP of 20 remain and nobody has checked in.
    const components = [
      { kind: 'pace', value: 0.5, weight: 0.35 / 0.85 },
      { kind: 'scope', value: 1, weight: 0.2 / 0.85 },
      { kind: 'flow', value: 1, weight: 0.2 / 0.85 },
      { kind: 'wip', value: 1, weight: 0.1 / 0.85 },
      { kind: 'confidence', value: null, weight: null },
    ];

    const result = sprintPulseResponseSchema.safeParse({ ...healthy, components });

    expect(result.data?.components).toEqual(components);
  });

  it('rejects an unknown component kind', () => {
    const response = withFirstComponent({ kind: 'morale' });

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([{ value: -0.1 }, { value: 1.1 }, { weight: -0.1 }, { weight: 1.1 }])(
    'rejects a component with %o',
    (changes) => {
      const response = withFirstComponent(changes);

      expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
    },
  );

  it('rejects 4 components', () => {
    const response = { ...healthy, components: healthyComponents.slice(0, 4) };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects a response without components', () => {
    const response = { ...healthy, components: undefined };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it('accepts the pace reason: a lag of 15% and 3 SP', () => {
    const result = sprintPulseResponseSchema.safeParse({ ...healthy, reasons: [pace] });

    expect(result.data?.reasons).toEqual([pace]);
  });

  it('accepts the scope reason: 3 SP added and 5 SP removed', () => {
    const result = sprintPulseResponseSchema.safeParse({ ...healthy, reasons: [scope] });

    expect(result.data?.reasons).toEqual([scope]);
  });

  it('accepts the flow reason with blocked and stale issues', () => {
    const result = sprintPulseResponseSchema.safeParse({ ...healthy, reasons: [flow] });

    expect(result.data?.reasons).toEqual([flow]);
  });

  it('accepts the workload reason without naming the person', () => {
    const result = sprintPulseResponseSchema.safeParse({ ...healthy, reasons: [wip] });

    expect(result.data?.reasons).toEqual([wip]);
  });

  it('accepts the confidence reason with the average of 1', () => {
    const result = sprintPulseResponseSchema.safeParse({ ...healthy, reasons: [confidence] });

    expect(result.data?.reasons).toEqual([confidence]);
  });

  it('accepts the participation reason: 1 of 5 in the last 2 working days', () => {
    const result = sprintPulseResponseSchema.safeParse({ ...healthy, reasons: [participation] });

    expect(result.data?.reasons).toEqual([participation]);
  });

  it('accepts an empty list of reasons', () => {
    expect(sprintPulseResponseSchema.safeParse(healthy).data?.reasons).toEqual([]);
  });

  it('accepts the three main reasons in the order of the server', () => {
    const reasons = [pace, scope, flow];

    const result = sprintPulseResponseSchema.safeParse({ ...healthy, reasons });

    expect(result.data?.reasons).toEqual(reasons);
  });

  it('rejects an unknown reason kind', () => {
    const response = { ...healthy, reasons: [{ kind: 'morale' }] };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects 4 reasons', () => {
    const response = { ...healthy, reasons: [pace, scope, flow, wip] };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['an unknown unit of pace', { ...pace, unit: 'hours' }],
    ['an unknown unit of scope', { ...scope, unit: 'hours' }],
    ['an unknown issue state', { ...flow, issues: [{ ...flow.issues[0], state: 'done' }] }],
  ])('rejects %s', (_, reason) => {
    const response = { ...healthy, reasons: [reason] };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['a lag size of 0', { ...pace, size: 0 }],
    ['a fractional lag size', { ...pace, size: 1.5 }],
    ['a lag below 0', { ...pace, lag: -0.1 }],
    ['a lag above 1', { ...pace, lag: 1.1 }],
  ])('rejects %s', (_, reason) => {
    const response = { ...healthy, reasons: [reason] };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it('accepts an added share above the whole commitment', () => {
    const reason = { ...scope, added: { size: 30, share: 1.5 } };

    const result = sprintPulseResponseSchema.safeParse({ ...healthy, reasons: [reason] });

    expect(result.success).toBe(true);
  });

  it.each([
    ['a negative added size', { ...scope, added: { size: -1, share: 0 } }],
    ['a fractional removed size', { ...scope, removed: { size: 0.5, share: 0 } }],
    ['a fractional added size', { ...scope, added: { ...scope.added, size: 1.5 } }],
    ['a negative removed size', { ...scope, removed: { ...scope.removed, size: -1 } }],
    ['a negative added share', { ...scope, added: { ...scope.added, share: -0.1 } }],
    ['a negative removed share', { ...scope, removed: { size: 0, share: -0.1 } }],
  ])('rejects %s', (_, reason) => {
    const response = { ...healthy, reasons: [reason] };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['an empty list of issues', { ...flow, issues: [] }],
    ['a fractional stale limit', { ...flow, quietDays: 1.5 }],
    ['an issue id that is not a UUID', { ...flow, issues: [{ ...flow.issues[0], id: '7' }] }],
  ])('rejects %s', (_, reason) => {
    const response = { ...healthy, reasons: [reason] };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['no overloaded people', { ...wip, people: 0 }],
    ['a fractional limit', { ...wip, limit: 1.5 }],
    ['a fractional number of people', { ...wip, people: 1.5 }],
  ])('rejects %s', (_, reason) => {
    const response = { ...healthy, reasons: [reason] };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['an average confidence of 5.1', { ...confidence, average: 5.1 }],
    ['an average confidence below 1', { ...confidence, average: 0.9 }],
  ])('rejects %s', (_, reason) => {
    const response = { ...healthy, reasons: [reason] };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['no authors', { ...participation, authors: 0 }],
    ['no participants', { ...participation, participants: 0 }],
    ['a window of 0 days', { ...participation, days: 0 }],
    ['a fractional number of authors', { ...participation, authors: 1.5 }],
    ['a fractional number of participants', { ...participation, participants: 1.5 }],
    ['a fractional window', { ...participation, days: 1.5 }],
  ])('rejects %s', (_, reason) => {
    const response = { ...healthy, reasons: [reason] };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['the pace reason without kind', { ...pace, kind: undefined }],
    ['the pace reason without unit', { ...pace, unit: undefined }],
    ['the pace reason without lag', { ...pace, lag: undefined }],
    ['the pace reason without size', { ...pace, size: undefined }],
    ['the scope reason without kind', { ...scope, kind: undefined }],
    ['the scope reason without unit', { ...scope, unit: undefined }],
    ['the scope reason without added', { ...scope, added: undefined }],
    ['the scope reason without removed', { ...scope, removed: undefined }],
    ['added work without size', { ...scope, added: { ...scope.added, size: undefined } }],
    ['added work without share', { ...scope, added: { ...scope.added, share: undefined } }],
    ['removed work without size', { ...scope, removed: { ...scope.removed, size: undefined } }],
    ['removed work without share', { ...scope, removed: { ...scope.removed, share: undefined } }],
    ['the flow reason without kind', { ...flow, kind: undefined }],
    ['the flow reason without quietDays', { ...flow, quietDays: undefined }],
    ['the flow reason without issues', { ...flow, issues: undefined }],
    ['a stuck issue without id', { ...flow, issues: [{ ...flow.issues[0], id: undefined }] }],
    ['a stuck issue without key', { ...flow, issues: [{ ...flow.issues[0], key: undefined }] }],
    ['a stuck issue without title', { ...flow, issues: [{ ...flow.issues[0], title: undefined }] }],
    ['a stuck issue without state', { ...flow, issues: [{ ...flow.issues[0], state: undefined }] }],
    ['the workload reason without kind', { ...wip, kind: undefined }],
    ['the workload reason without people', { ...wip, people: undefined }],
    ['the workload reason without limit', { ...wip, limit: undefined }],
    ['the confidence reason without kind', { ...confidence, kind: undefined }],
    ['the confidence reason without average', { ...confidence, average: undefined }],
    ['the participation reason without kind', { ...participation, kind: undefined }],
    ['the participation reason without authors', { ...participation, authors: undefined }],
    [
      'the participation reason without participants',
      { ...participation, participants: undefined },
    ],
    ['the participation reason without days', { ...participation, days: undefined }],
  ])('rejects %s', (_, reason) => {
    const response = { ...healthy, reasons: [reason] };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects a response without reasons', () => {
    const response = { ...healthy, reasons: undefined };

    expect(sprintPulseResponseSchema.safeParse(response).success).toBe(false);
  });
});

const parseCardiogram = (cardiogram: unknown) =>
  sprintPulseResponseSchema.safeParse({ ...healthy, cardiogram });

const withFirstDay = (changes: object) => {
  const [first, ...rest] = midSprint.days;
  return { ...midSprint, days: [{ ...first, ...changes }, ...rest] };
};

describe('sprintPulseResponseSchema: cardiogram', () => {
  it('accepts the days of the middle of a sprint: with a score and empty', () => {
    expect(parseCardiogram(midSprint).data?.cardiogram).toEqual(midSprint);
  });

  it('rejects a response without the cardiogram', () => {
    expect(parseCardiogram(undefined).success).toBe(false);
  });

  it.each([
    ['the cardiogram without today', { ...midSprint, today: undefined }],
    ['the cardiogram without days', { ...midSprint, days: undefined }],
    ['a day with a score without date', withFirstDay({ date: undefined })],
    ['a day with a score without score', withFirstDay({ score: undefined })],
    ['a day with a score without zone', withFirstDay({ zone: undefined })],
    ['an empty day without date', withFirstDay({ ...emptyDay('2027-01-04'), date: undefined })],
    ['an empty day without score', withFirstDay({ ...emptyDay('2027-01-04'), score: undefined })],
    ['an empty day without zone', withFirstDay({ ...emptyDay('2027-01-04'), zone: undefined })],
  ])('rejects %s', (_, cardiogram) => {
    expect(parseCardiogram(cardiogram).success).toBe(false);
  });

  it('rejects an empty list of days', () => {
    expect(parseCardiogram({ ...midSprint, days: [] }).success).toBe(false);
  });

  it('rejects a day with an invalid date', () => {
    expect(parseCardiogram(withFirstDay({ date: '2027-02-30' })).success).toBe(false);
  });

  it('rejects an invalid date of today', () => {
    expect(parseCardiogram({ ...midSprint, today: '11.01.2027' }).success).toBe(false);
  });

  it('rejects a day with a score of 101', () => {
    expect(parseCardiogram(withFirstDay({ score: 101 })).success).toBe(false);
  });

  it('rejects a day with an unknown zone', () => {
    expect(parseCardiogram(withFirstDay({ zone: 'flatline' })).success).toBe(false);
  });

  it.each([
    ['a score without a zone', { zone: null }],
    ['a zone without a score', { score: null }],
  ])('rejects a day with %s', (_, changes) => {
    expect(parseCardiogram(withFirstDay(changes)).success).toBe(false);
  });

  it('accepts the first day of a sprint: only today has a score', () => {
    const firstDay = {
      today: '2027-01-04',
      days: [
        { date: '2027-01-04', score: 100, zone: 'steady' },
        ...['05', '06', '07', '08', '11', '12', '13', '14', '15'].map((day) =>
          emptyDay(`2027-01-${day}`),
        ),
      ],
    };

    expect(parseCardiogram(firstDay).data?.cardiogram).toEqual(firstDay);
  });
});
