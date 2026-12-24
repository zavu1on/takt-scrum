import type {
  AcceptanceCriterion,
  IssueEpic,
  IssueSprint,
  IssueSummary,
  IssueUser,
  Label,
} from '@takt/contracts';
import type { JSONContent } from '@tiptap/react';

/**
 * The issue card as the frontend handles it, the same shape as `IssueDetail` of the contracts.
 * It is written out because the type inferred from `richTextDocSchema` is recursive, and
 * TypeScript fails on it with TS2589 inside the TanStack Query generics. The description is a
 * plain Tiptap JSON here.
 */
export type IssueCard = IssueSummary & {
  description: JSONContent | null;
  acceptanceCriteria: AcceptanceCriterion[];
  assignee: IssueUser | null;
  reporter: IssueUser | null;
  epic: IssueEpic | null;
  labels: Label[];
  sprint: IssueSprint | null;
  createdAt: string;
  updatedAt: string;
};
