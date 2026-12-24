import { draftText } from './draft-text';

const labels = {
  backlog: 'Backlog',
  todo: 'To Do',
  in_progress: 'In Progress',
  review: 'Review',
  done: 'Done',
};

describe('draftText', () => {
  it('writes one line per issue with its key, title and status', () => {
    const issues = [
      { key: 'TKT-2', title: 'Описать API', status: 'in_progress' as const },
      { key: 'TKT-1', title: 'Форма входа', status: 'done' as const },
    ];
    expect(draftText(issues, (status) => labels[status])).toBe(
      'TKT-2 Описать API (In Progress)\nTKT-1 Форма входа (Done)',
    );
  });

  // Each line is "TKT-n <title> (Done)". With a title of 984 characters a line has 997.
  const longIssue = (key: string, length = 984) => ({
    key,
    title: 'я'.repeat(length),
    status: 'done' as const,
  });

  it('keeps only the first whole lines that fit into 2000 characters', () => {
    const issues = [longIssue('TKT-1'), longIssue('TKT-2'), longIssue('TKT-3', 1)];
    const text = draftText(issues, (status) => labels[status]);
    expect(text.split('\n').map((line) => line.slice(0, 5))).toEqual(['TKT-1', 'TKT-2']);
    expect(text).toHaveLength(1995);
  });

  it('stops at the first line that does not fit, although a later one would', () => {
    const issues = [longIssue('TKT-1'), longIssue('TKT-2', 1100), longIssue('TKT-3', 1)];
    expect(draftText(issues, (status) => labels[status])).toHaveLength(997);
  });

  it('takes a line that ends exactly at the limit', () => {
    expect(draftText([longIssue('TKT-1', 1987)], (status) => labels[status])).toHaveLength(2000);
  });
});
