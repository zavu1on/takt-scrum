import { useQuery } from '@tanstack/react-query';
import { issueSearchQuery } from '@/entities/issue';
import { useCurrentOrganization } from '@/entities/organization';
import { useDebouncedValue } from '@/shared/lib/use-debounced-value';

const DEBOUNCE_MS = 250;

/**
 * Searches the issues of the current organization while the user types.
 * @param text The text of the field, the spaces at the edges do not count.
 * @returns The answer and the error of the search. The old answer stays until the new one comes,
 * and `isCurrent` tells whether they belong to the current text.
 */
export function useIssueSearch(text: string) {
  const { organization } = useCurrentOrganization();
  const trimmed = text.trim();
  const debounced = useDebouncedValue(trimmed, DEBOUNCE_MS);
  const { data, isError, isPlaceholderData } = useQuery({
    ...issueSearchQuery(organization?.id ?? '', debounced),
    enabled: Boolean(organization) && debounced !== '',
  });
  return { data, isError, isCurrent: trimmed === debounced && !isPlaceholderData };
}
