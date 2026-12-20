import {
  ISSUE_TITLE_MAX,
  ISSUE_TYPES,
  STORY_POINTS_SCALE,
  type IssueType,
  type StoryPoints,
} from '@takt/contracts';

export type QuickIssueError =
  | 'titleRequired'
  | 'titleTooLong'
  | 'storyPointsOutOfScale'
  | 'epicEstimate';

export type QuickIssueParse =
  | { ok: true; value: { type: IssueType; title: string; storyPoints: StoryPoints | null } }
  | { ok: false; error: QuickIssueError };

const WORD = /^(\S+)\s*/;
const ESTIMATE = /^#(\d+)$/;

function issueTypeOf(word: string): IssueType | undefined {
  if (!word.startsWith('/')) return undefined;
  const name = word.slice(1).toLowerCase();
  return ISSUE_TYPES.find((type) => type === name);
}

/**
 * Parses the text of the quick input. Type (`/bug`) and estimate (`#5`) prefixes are read only
 * at the start of the text, in any order. The first other word starts the title.
 * @param text The raw text of the field.
 * @returns The issue to create, or the first error found.
 */
export function parseQuickIssueInput(text: string): QuickIssueParse {
  let rest = text.trim();
  let type: IssueType = 'task';
  let points: number | null = null;

  for (;;) {
    const match = WORD.exec(rest);
    if (!match) break;
    const word = match[1]!;
    const prefixType = issueTypeOf(word);
    const estimate = ESTIMATE.exec(word);
    if (prefixType) type = prefixType;
    else if (estimate) points = Number(estimate[1]);
    else break;
    rest = rest.slice(match[0].length);
  }

  const title = rest.trim();
  if (!title) return { ok: false, error: 'titleRequired' };
  if (title.length > ISSUE_TITLE_MAX) return { ok: false, error: 'titleTooLong' };
  if (points === null) return { ok: true, value: { type, title, storyPoints: null } };
  const storyPoints = STORY_POINTS_SCALE.find((value) => value === points);
  if (storyPoints === undefined) return { ok: false, error: 'storyPointsOutOfScale' };
  if (type === 'epic') return { ok: false, error: 'epicEstimate' };
  return { ok: true, value: { type, title, storyPoints } };
}
