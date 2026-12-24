import { CHECK_IN_TEXT_MAX, type CheckInDraftResponse, type IssueStatus } from '@takt/contracts';

/**
 * The text that «Что сделал» starts with: one line for each issue. Only the first lines that fit
 * into the limit of the field as a whole stay.
 */
export function draftText(
  issues: CheckInDraftResponse['issues'],
  statusLabel: (status: IssueStatus) => string,
): string {
  let text = '';
  for (const { key, title, status } of issues) {
    const line = `${key} ${title} (${statusLabel(status)})`;
    const next = text ? `${text}\n${line}` : line;
    if (next.length > CHECK_IN_TEXT_MAX) break;
    text = next;
  }
  return text;
}
