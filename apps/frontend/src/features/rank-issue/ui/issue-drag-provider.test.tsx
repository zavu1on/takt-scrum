import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BacklogResponse, MoveIssueRequest } from '@takt/contracts';
import { BacklogIssueRow, backlogQuery, moveIssueToSection } from '@/entities/issue';
import {
  backlogSectionsAre,
  issueIsMoved,
  makeIssue,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import { server } from '@/test/server';
import { IssueDragProvider } from './issue-drag-provider';
import { SortableIssueList } from './sortable-issue-list';

const ORG = '11111111-1111-4111-8111-111111111111';

/** Two lists in one provider, one per section of the backlog in the cache. */
function Lists() {
  const { data } = useQuery(backlogQuery(ORG, 'TKT'));
  if (!data) return null;
  return (
    <>
      {data.sections.map((section) => {
        const sprintId = section.kind === 'sprint' ? section.sprint.id : null;
        const name = section.kind === 'sprint' ? section.sprint.name : 'Бэклог';
        return (
          <section key={name} aria-label={name}>
            <SortableIssueList
              sectionId={sprintId ? `sprint:${sprintId}` : 'backlog'}
              sectionName={name}
              sprintId={sprintId}
              label={name}
              issues={section.issues}
              canRank
              empty={<p>В спринте пока нет задач</p>}
              renderRow={({ ...issue }, { ref, overlay, ...row }) => (
                <BacklogIssueRow
                  key={issue.id}
                  issue={issue}
                  {...row}
                  aria-hidden={overlay}
                  ref={(node) => {
                    if (typeof ref === 'function') ref(node);
                  }}
                />
              )}
            />
          </section>
        );
      })}
    </>
  );
}

function renderLists() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <IssueDragProvider organizationId={ORG} projectKey="TKT">
        <Lists />
      </IssueDragProvider>
    </QueryClientProvider>,
  );
}

/**
 * jsdom has no layout, so the keyboard sensor of dnd-kit sees every rect at zero. Rows and empty
 * texts get a rect by their order in the document, one under another.
 */
function stackRects() {
  const original = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const stacked = [...document.querySelectorAll('ol[aria-label] > li, [data-section-empty]')];
    const index = stacked.indexOf(this);
    if (index < 0) return original.call(this);
    const top = index * 50;
    return {
      x: 0,
      y: top,
      top,
      left: 0,
      width: 300,
      height: 40,
      right: 300,
      bottom: top + 40,
      toJSON() {},
    };
  };
  return () => {
    Element.prototype.getBoundingClientRect = original;
  };
}

describe('IssueDragProvider', () => {
  let restoreRects: () => void;
  beforeEach(() => {
    restoreRects = stackRects();
  });
  afterEach(() => restoreRects());

  /** Serves the backlog from a state that follows the moves, like the server. */
  function serve(initial: BacklogResponse) {
    let backlog = initial;
    const moves: ({ issueId: string } & MoveIssueRequest)[] = [];
    server.use(
      backlogSectionsAre(initial.sections),
      issueIsMoved((issueId, request) => {
        moves.push({ issueId, ...request });
        backlog = moveIssueToSection(backlog, { issueId, ...request });
        server.use(backlogSectionsAre(backlog.sections));
      }),
    );
    return moves;
  }

  it('moves a row from the backlog into an empty sprint with the keyboard', async () => {
    const sprint = makeSprint({ name: 'Спринт 1' });
    const one = makeIssue({ key: 'TKT-1' });
    const two = makeIssue({ key: 'TKT-2' });
    const moves = serve({
      sections: [makeSprintSection(sprint, []), { kind: 'backlog', issues: [one, two] }],
      velocity: null,
      velocitySprints: 0,
    });
    renderLists();
    await screen.findByText('TKT-1');

    screen.getByRole('button', { name: 'Переместить TKT-1' }).focus();
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{ArrowUp}');
    await userEvent.keyboard(' ');

    await waitFor(() =>
      expect(moves).toEqual([{ issueId: one.id, sprintId: sprint.id, afterIssueId: null }]),
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'Спринт 1' })).getByText('TKT-1'),
      ).toBeInTheDocument(),
    );
    expect(
      within(screen.getByRole('region', { name: 'Бэклог' })).queryByText('TKT-1'),
    ).not.toBeInTheDocument();
  });

  it('moves the only row of a sprint to the backlog before the first row', async () => {
    const sprint = makeSprint({ name: 'Спринт 1' });
    const one = makeIssue({ key: 'TKT-1' });
    const two = makeIssue({ key: 'TKT-2' });
    const moves = serve({
      sections: [makeSprintSection(sprint, [one]), { kind: 'backlog', issues: [two] }],
      velocity: null,
      velocitySprints: 0,
    });
    renderLists();
    await screen.findByText('TKT-1');

    screen.getByRole('button', { name: 'Переместить TKT-1' }).focus();
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard(' ');

    await waitFor(() =>
      expect(moves).toEqual([{ issueId: one.id, sprintId: null, afterIssueId: null }]),
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'Бэклог' }))
          .getAllByRole('listitem')
          .map((row) => /TKT-\d/.exec(row.textContent ?? '')?.[0]),
      ).toEqual(['TKT-1', 'TKT-2']),
    );
    expect(screen.getByText('В спринте пока нет задач')).toBeInTheDocument();
  });

  it('reorders the rows inside a sprint', async () => {
    const sprint = makeSprint({ name: 'Спринт 1' });
    const [one, two, three] = ['TKT-1', 'TKT-2', 'TKT-3'].map((key) => makeIssue({ key }));
    const moves = serve({
      sections: [makeSprintSection(sprint, [one!, two!, three!]), { kind: 'backlog', issues: [] }],
      velocity: null,
      velocitySprints: 0,
    });
    renderLists();
    await screen.findByText('TKT-1');

    screen.getByRole('button', { name: 'Переместить TKT-3' }).focus();
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    await userEvent.keyboard(' ');

    await waitFor(() =>
      expect(moves).toEqual([{ issueId: three!.id, sprintId: sprint.id, afterIssueId: null }]),
    );
  });

  it('sends no request after Esc over another section and puts the row back', async () => {
    const sprint = makeSprint({ name: 'Спринт 1' });
    const one = makeIssue({ key: 'TKT-1' });
    const moves = serve({
      sections: [makeSprintSection(sprint, []), { kind: 'backlog', issues: [one] }],
      velocity: null,
      velocitySprints: 0,
    });
    renderLists();
    await screen.findByText('TKT-1');

    screen.getByRole('button', { name: 'Переместить TKT-1' }).focus();
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{ArrowUp}');
    await userEvent.keyboard('{Escape}');

    expect(moves).toEqual([]);
    expect(
      within(screen.getByRole('region', { name: 'Бэклог' })).getByText('TKT-1'),
    ).toBeInTheDocument();
  });

  describe('with an epic', () => {
    async function liftEpic() {
      const sprint = makeSprint({ name: 'Спринт 1' });
      const epic = makeIssue({ key: 'TKT-1', type: 'epic' });
      const moves = serve({
        sections: [makeSprintSection(sprint, []), { kind: 'backlog', issues: [epic] }],
        velocity: null,
        velocitySprints: 0,
      });
      renderLists();
      await screen.findByText('TKT-1');
      screen.getByRole('button', { name: 'Переместить TKT-1' }).focus();
      await userEvent.keyboard(' ');
      return moves;
    }

    it('does not highlight a sprint section and sends no request on the drop', async () => {
      const moves = await liftEpic();
      await userEvent.keyboard('{ArrowUp}');
      expect(document.querySelector('[data-drop-target]')).toBeNull();
      await userEvent.keyboard(' ');
      expect(moves).toEqual([]);
      expect(
        within(screen.getByRole('region', { name: 'Бэклог' })).getByText('TKT-1'),
      ).toBeInTheDocument();
    });
  });

  it('sends no request when an epic is dropped where a sprint section is, though a backlog row is closest', async () => {
    const sprint = makeSprint({ name: 'Спринт 1' });
    const epic = makeIssue({ key: 'TKT-1', type: 'epic' });
    const moves = serve({
      sections: [
        makeSprintSection(sprint, [makeIssue({ key: 'TKT-3' })]),
        { kind: 'backlog', issues: [epic, makeIssue({ key: 'TKT-2' })] },
      ],
      velocity: null,
      velocitySprints: 0,
    });
    renderLists();
    await screen.findByText('TKT-1');
    // The sprint list covers the place of the row TKT-2, as when the pointer is over the sprint.
    const list = screen.getByRole('list', { name: 'Спринт 1' });
    const stacked = Element.prototype.getBoundingClientRect;
    vi.spyOn(list, 'getBoundingClientRect').mockImplementation(() => ({
      ...stacked.call(list),
      top: 90,
      left: 0,
      right: 300,
      bottom: 200,
    }));

    screen.getByRole('button', { name: 'Переместить TKT-1' }).focus();
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard(' ');

    expect(moves).toEqual([]);
    expect(
      within(screen.getByRole('region', { name: 'Бэклог' }))
        .getAllByRole('listitem')
        .map((row) => /TKT-\d/.exec(row.textContent ?? '')?.[0]),
    ).toEqual(['TKT-1', 'TKT-2']);
  });

  describe('with an active and a planned sprint', () => {
    function twoSprints(backlogIssues: ReturnType<typeof makeIssue>[]) {
      const active = makeSprint({ name: 'Спринт 1', status: 'active' });
      const planned = makeSprint({ name: 'Спринт 2' });
      const moves = serve({
        sections: [
          makeSprintSection(active, [makeIssue({ key: 'TKT-3' })]),
          makeSprintSection(planned, []),
          { kind: 'backlog', issues: backlogIssues },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      return { active, planned, moves };
    }

    it('puts a backlog row dropped over the active sprint section into it and sends the move', async () => {
      const row = makeIssue({ key: 'TKT-1' });
      const { active, moves } = twoSprints([row]);
      renderLists();
      await screen.findByText('TKT-1');

      screen.getByRole('button', { name: 'Переместить TKT-1' }).focus();
      await userEvent.keyboard(' ');
      await userEvent.keyboard('{ArrowUp}{ArrowUp}');
      await userEvent.keyboard(' ');

      await waitFor(() =>
        expect(moves).toEqual([expect.objectContaining({ issueId: row.id, sprintId: active.id })]),
      );
      await waitFor(() =>
        expect(
          within(screen.getByRole('region', { name: 'Спринт 1' })).getByText('TKT-1'),
        ).toBeInTheDocument(),
      );
    });

    it('puts an epic lifted over the active sprint section back and sends no request', async () => {
      const epic = makeIssue({ key: 'TKT-1', type: 'epic' });
      const { moves } = twoSprints([epic]);
      renderLists();
      await screen.findByText('TKT-1');

      screen.getByRole('button', { name: 'Переместить TKT-1' }).focus();
      await userEvent.keyboard(' ');
      await userEvent.keyboard('{ArrowUp}{ArrowUp}');
      expect(document.querySelector('[data-drop-target]')).toBeNull();
      await userEvent.keyboard(' ');

      expect(moves).toEqual([]);
      expect(
        within(screen.getByRole('region', { name: 'Бэклог' })).getByText('TKT-1'),
      ).toBeInTheDocument();
    });
  });

  it('highlights the sprint section that takes a task', async () => {
    const sprint = makeSprint({ name: 'Спринт 1' });
    serve({
      sections: [
        makeSprintSection(sprint, []),
        { kind: 'backlog', issues: [makeIssue({ key: 'TKT-1' })] },
      ],
      velocity: null,
      velocitySprints: 0,
    });
    renderLists();
    await screen.findByText('TKT-1');
    screen.getByRole('button', { name: 'Переместить TKT-1' }).focus();
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{ArrowUp}');
    await waitFor(() => expect(document.querySelector('[data-drop-target]')).not.toBeNull());
    await userEvent.keyboard('{Escape}');
  });

  it('announces the move into a sprint section', async () => {
    const sprint = makeSprint({ name: 'Спринт 1' });
    serve({
      sections: [
        makeSprintSection(sprint, [makeIssue({ key: 'TKT-2' })]),
        { kind: 'backlog', issues: [makeIssue({ key: 'TKT-1' })] },
      ],
      velocity: null,
      velocitySprints: 0,
    });
    renderLists();
    await screen.findByText('TKT-1');
    screen.getByRole('button', { name: 'Переместить TKT-1' }).focus();
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{ArrowUp}');
    await waitFor(() =>
      expect(document.body).toHaveTextContent(
        'Задача TKT-1 перемещена в «Спринт 1» на позицию 1 из 2',
      ),
    );
    await userEvent.keyboard('{Escape}');
  });
});
