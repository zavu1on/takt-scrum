import type { IssueCard } from '@/entities/issue';

/**
 * The body of `PATCH .../issues/:issueRef`. It is written out because `z.infer` of
 * `updateIssueRequestSchema` fails with TS2589: the rich text schema is recursive.
 */
export interface UpdateIssueBody {
  title?: string;
  description?: IssueCard['description'];
  acceptanceCriteria?: IssueCard['acceptanceCriteria'];
  type?: IssueCard['type'];
  status?: IssueCard['status'];
  priority?: IssueCard['priority'];
  storyPoints?: IssueCard['storyPoints'];
  assigneeId?: string | null;
  epicId?: string | null;
  labelIds?: string[];
}
