import type { IssueSearchResult } from '@takt/contracts';
import { IssueTypeIcon } from '@/entities/issue';

/** The content of a found issue: its type, key, title and project. */
export function IssueResultRow({ result }: { result: IssueSearchResult }) {
  return (
    <>
      <IssueTypeIcon type={result.type} />
      <span className="shrink-0 font-medium">{result.key}</span>{' '}
      <span className="min-w-0 flex-1 truncate">
        {result.title}
        {' · '}
        <span className="text-muted-foreground">{result.project.name}</span>
      </span>
    </>
  );
}
