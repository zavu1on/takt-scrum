import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { BOARD_COLUMNS, boardColumnOf, boardQuery } from '@/entities/issue';
import { BoardDndProvider } from './board-dnd-provider';
import { BoardDropColumn } from './board-drop-column';
import { DraggableBoardCard } from './draggable-board-card';

export const ORG = '11111111-1111-4111-8111-111111111111';
export const COLUMN_WIDTH = 300;

/** A test set of columns: one `BoardDropColumn` per status with the cards that stand in it. */
function Columns({ onOpen }: { onOpen?: (key: string) => void }) {
  const { data } = useQuery(boardQuery(ORG, 'TKT'));
  if (!data) return null;
  return (
    <>
      {BOARD_COLUMNS.map((status) => (
        <section key={status} aria-label={status}>
          <BoardDropColumn status={status}>
            {data.issues
              .filter((issue) => boardColumnOf(issue.status) === status)
              .map((issue) => (
                <DraggableBoardCard
                  key={issue.id}
                  issue={issue}
                  onOpen={() => onOpen?.(issue.key)}
                />
              ))}
          </BoardDropColumn>
        </section>
      ))}
    </>
  );
}

/** Renders the test columns inside the provider. */
export function renderBoard({
  canMove = true,
  onOpen,
}: { canMove?: boolean; onOpen?: (key: string) => void } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <BoardDndProvider organizationId={ORG} projectKey="TKT" canMove={canMove}>
        <Columns onOpen={onOpen} />
      </BoardDndProvider>
    </QueryClientProvider>,
  );
}
