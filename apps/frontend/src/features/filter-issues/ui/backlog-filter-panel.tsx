import { useResolvedBacklogFilter } from '../lib/use-resolved-backlog-filter';
import { BacklogFilterBar } from './backlog-filter-bar';

interface BacklogFilterPanelProps {
  organizationId: string;
  projectKey: string;
}

/** The filters of the backlog page. They sit above all sections and write into the page address. */
export function BacklogFilterPanel({ organizationId, projectKey }: BacklogFilterPanelProps) {
  const { filter, setFilter, options, isReady } = useResolvedBacklogFilter(
    organizationId,
    projectKey,
  );
  if (!isReady) return null;
  return <BacklogFilterBar filter={filter} onChange={setFilter} options={options} />;
}
