import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BacklogResponse, MoveIssueRequest } from '@takt/contracts';
import { backlogQuery, moveIssueToSection } from '@/entities/issue';
import {
  backlogSectionsAre,
  issueIsMoved,
  makeIssue,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import { server } from '@/test/server';
import { IssueDragProvider } from './issue-drag-provider';
import { SectionIssueList } from './section-issue-list';

const ORG = '11111111-1111-4111-8111-111111111111';

interface HarnessProps {
  canRank?: boolean;
  openIssueKey?: string;
  onOpenIssue?: (key: string) => void;
}

/** One list per section of the backlog in the cache, inside one provider. */
function Lists({ canRank = true, openIssueKey, onOpenIssue }: HarnessProps) {
  const { data } = useQuery(backlogQuery(ORG, 'TKT'));
  if (!data) return null;
  return (
    <>
      {data.sections.map((section) => {
        const sprintId = section.kind === 'sprint' ? section.sprint.id : null;
        const name = section.kind === 'sprint' ? section.sprint.name : 'Бэклог';
        return (
          <section key={name} aria-label={name}>
            <SectionIssueList
              sprintId={sprintId}
              sectionName={name}
              label={name}
              issues={section.issues}
              backlog={data}
              canRank={canRank}
              openIssueKey={openIssueKey}
              onOpenIssue={onOpenIssue}
              empty={<p>В спринте пока нет задач</p>}
            />
          </section>
        );
      })}
    </>
  );
}

function renderLists(props: HarnessProps = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <IssueDragProvider organizationId={ORG} projectKey="TKT">
        <Lists {...props} />
      </IssueDragProvider>
    </QueryClientProvider>,
  );
}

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

const keysIn = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((row) => /TKT-\d/.exec(row.textContent ?? '')?.[0]);

describe('SectionIssueList', () => {
  const sprint = makeSprint({ name: 'Спринт 1' });

  it('shows the rows of a sprint with type, key, title and estimate', async () => {
    serve({
      sections: [
        makeSprintSection(sprint, [
          makeIssue({ key: 'TKT-1', type: 'bug', title: 'Падает вход', storyPoints: 5 }),
          makeIssue({ key: 'TKT-2', type: 'story', title: 'Онбординг', storyPoints: 3 }),
        ]),
        { kind: 'backlog', issues: [makeIssue({ key: 'TKT-3' })] },
      ],
      velocity: null,
      velocitySprints: 0,
    });
    renderLists();
    const rows = within(await screen.findByRole('list', { name: 'Спринт 1' })).getAllByRole(
      'listitem',
    );
    expect(rows[0]).toHaveTextContent('Bug TKT-1 Падает вход 5');
    expect(rows[1]).toHaveTextContent('Story TKT-2 Онбординг 3');
    expect(within(screen.getByRole('list', { name: 'Бэклог' })).queryByText('TKT-1')).toBeNull();
  });

  describe('opening the card', () => {
    beforeEach(() => {
      serve({
        sections: [
          makeSprintSection(sprint, [makeIssue({ key: 'TKT-1' })]),
          { kind: 'backlog', issues: [] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
    });

    it('opens on a click and marks the open row as current', async () => {
      const onOpenIssue = vi.fn<(key: string) => void>();
      renderLists({ onOpenIssue, openIssueKey: 'TKT-1' });
      const row = (await screen.findByText('TKT-1')).closest('li')!;
      expect(row).toHaveAttribute('aria-current', 'true');
      await userEvent.click(row);
      expect(onOpenIssue).toHaveBeenCalledWith('TKT-1');
    });

    it('opens on Enter', async () => {
      const onOpenIssue = vi.fn<(key: string) => void>();
      renderLists({ onOpenIssue });
      const row = (await screen.findByText('TKT-1')).closest('li')!;
      row.focus();
      await userEvent.keyboard('{Enter}');
      expect(onOpenIssue).toHaveBeenCalledWith('TKT-1');
    });
  });

  it('keeps the arrow focus inside the section', async () => {
    serve({
      sections: [
        makeSprintSection(sprint, [makeIssue({ key: 'TKT-1' }), makeIssue({ key: 'TKT-2' })]),
        { kind: 'backlog', issues: [makeIssue({ key: 'TKT-3' })] },
      ],
      velocity: null,
      velocitySprints: 0,
    });
    renderLists();
    const row = (await screen.findByText('TKT-2')).closest('li')!;
    row.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(row).toHaveFocus();
  });

  describe('Alt+arrows', () => {
    it('moves a sprint row up and keeps the focus on it', async () => {
      const [one, two, three] = ['TKT-1', 'TKT-2', 'TKT-3'].map((key) => makeIssue({ key }));
      const moves = serve({
        sections: [
          makeSprintSection(sprint, [one!, two!, three!]),
          { kind: 'backlog', issues: [] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderLists();
      const row = (await screen.findByText('TKT-3')).closest('li')!;
      row.focus();
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await waitFor(() => expect(keysIn('Спринт 1')).toEqual(['TKT-1', 'TKT-3', 'TKT-2']));
      expect(moves).toEqual([{ issueId: three!.id, sprintId: sprint.id, afterIssueId: one!.id }]);
      expect(screen.getByText('TKT-3').closest('li')).toHaveFocus();
    });

    it('sends nothing for Alt+ArrowDown on the last row of a sprint', async () => {
      const moves = serve({
        sections: [
          makeSprintSection(sprint, [makeIssue({ key: 'TKT-1' }), makeIssue({ key: 'TKT-2' })]),
          { kind: 'backlog', issues: [makeIssue({ key: 'TKT-3' })] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderLists();
      const row = (await screen.findByText('TKT-2')).closest('li')!;
      row.focus();
      await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
      expect(keysIn('Спринт 1')).toEqual(['TKT-1', 'TKT-2']);
      expect(moves).toEqual([]);
    });
  });

  describe('an active sprint section', () => {
    const active = makeSprint({ name: 'Спринт 1', status: 'active' });
    const sections = () => [
      makeSprintSection(active, [makeIssue({ key: 'TKT-1' }), makeIssue({ key: 'TKT-2' })]),
      makeSprintSection(makeSprint({ name: 'Спринт 2' })),
      { kind: 'backlog' as const, issues: [makeIssue({ key: 'TKT-3' })] },
    ];

    it('has rows with the handle and the menu, and opens the card on a click', async () => {
      const onOpenIssue = vi.fn<(key: string) => void>();
      serve({ sections: sections(), velocity: null, velocitySprints: 0 });
      renderLists({ onOpenIssue });
      const row = (await screen.findByText('TKT-1')).closest('li')!;
      expect(screen.getByRole('button', { name: 'Переместить TKT-1' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Действия с задачей TKT-1' })).toBeInTheDocument();
      await userEvent.click(row);
      expect(onOpenIssue).toHaveBeenCalledWith('TKT-1');
    });

    it('moves a row up with Alt+ArrowUp for a user with rank_backlog', async () => {
      const [one, two] = [makeIssue({ key: 'TKT-1' }), makeIssue({ key: 'TKT-2' })];
      const moves = serve({
        sections: [makeSprintSection(active, [one!, two!]), { kind: 'backlog', issues: [] }],
        velocity: null,
        velocitySprints: 0,
      });
      renderLists();
      const row = (await screen.findByText('TKT-2')).closest('li')!;
      row.focus();
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await waitFor(() => expect(keysIn('Спринт 1')).toEqual(['TKT-2', 'TKT-1']));
      expect(moves).toEqual([{ issueId: two!.id, sprintId: active.id, afterIssueId: null }]);
    });

    it('sends nothing for Alt+ArrowUp without rank_backlog', async () => {
      const moves = serve({ sections: sections(), velocity: null, velocitySprints: 0 });
      renderLists({ canRank: false });
      const row = (await screen.findByText('TKT-2')).closest('li')!;
      row.focus();
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      expect(keysIn('Спринт 1')).toEqual(['TKT-1', 'TKT-2']);
      expect(moves).toEqual([]);
    });
  });

  describe('row menu', () => {
    const second = makeSprint({ name: 'Спринт 2' });
    const trigger = (key: string) =>
      screen.queryByRole('button', { name: `Действия с задачей ${key}` });

    it('moves a backlog issue to the end of a sprint with a command', async () => {
      const one = makeIssue({ key: 'TKT-1' });
      const three = makeIssue({ key: 'TKT-3' });
      const moves = serve({
        sections: [
          makeSprintSection(sprint, [one]),
          { kind: 'backlog', issues: [makeIssue({ key: 'TKT-2' }), three] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderLists();
      await userEvent.click(
        await screen.findByRole('button', { name: 'Действия с задачей TKT-3' }),
      );
      await userEvent.click(
        await screen.findByRole('menuitem', { name: 'Переместить в «Спринт 1»' }),
      );
      await waitFor(() => expect(keysIn('Спринт 1')).toEqual(['TKT-1', 'TKT-3']));
      expect(moves).toEqual([{ issueId: three.id, sprintId: sprint.id, afterIssueId: one.id }]);
      expect(keysIn('Бэклог')).toEqual(['TKT-2']);
    });

    it('moves a sprint issue to the backlog with a command', async () => {
      const one = makeIssue({ key: 'TKT-1' });
      const moves = serve({
        sections: [
          makeSprintSection(sprint, [one]),
          { kind: 'backlog', issues: [makeIssue({ key: 'TKT-2' }), makeIssue({ key: 'TKT-3' })] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderLists();
      await userEvent.click(
        await screen.findByRole('button', { name: 'Действия с задачей TKT-1' }),
      );
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Переместить в бэклог' }));
      await waitFor(() => expect(keysIn('Бэклог')).toEqual(['TKT-1', 'TKT-2', 'TKT-3']));
      expect(moves).toEqual([{ issueId: one.id, sprintId: null, afterIssueId: null }]);
      expect(screen.getByText('В спринте пока нет задач')).toBeInTheDocument();
    });

    it('does not offer the own sprint of the issue', async () => {
      serve({
        sections: [
          makeSprintSection(sprint, [makeIssue({ key: 'TKT-1' })]),
          makeSprintSection(second),
          { kind: 'backlog', issues: [] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderLists();
      await userEvent.click(
        await screen.findByRole('button', { name: 'Действия с задачей TKT-1' }),
      );
      const names = (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
      expect(names).toEqual(['Переместить в «Спринт 2»', 'Переместить в бэклог']);
    });

    it('has no button for an epic', async () => {
      serve({
        sections: [
          makeSprintSection(sprint),
          { kind: 'backlog', issues: [makeIssue({ key: 'TKT-1', type: 'epic' })] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderLists();
      await screen.findByText('TKT-1');
      expect(trigger('TKT-1')).toBeNull();
    });

    it('has no button when the project has no sprints', async () => {
      serve({
        sections: [{ kind: 'backlog', issues: [makeIssue({ key: 'TKT-1' })] }],
        velocity: null,
        velocitySprints: 0,
      });
      renderLists();
      await screen.findByText('TKT-1');
      expect(screen.queryByRole('button', { name: /^Действия с задачей/ })).toBeNull();
    });

    it('has no button without rank_backlog', async () => {
      serve({
        sections: [
          makeSprintSection(sprint, [makeIssue({ key: 'TKT-1' })]),
          { kind: 'backlog', issues: [makeIssue({ key: 'TKT-2' })] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderLists({ canRank: false });
      await screen.findByText('TKT-1');
      expect(screen.queryByRole('button', { name: /^Действия с задачей/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /^Переместить/ })).toBeNull();
    });

    it('does not open the card when a command is chosen', async () => {
      const onOpenIssue = vi.fn<(key: string) => void>();
      serve({
        sections: [
          makeSprintSection(sprint),
          { kind: 'backlog', issues: [makeIssue({ key: 'TKT-1' })] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderLists({ onOpenIssue });
      await userEvent.click(
        await screen.findByRole('button', { name: 'Действия с задачей TKT-1' }),
      );
      await userEvent.click(
        await screen.findByRole('menuitem', { name: 'Переместить в «Спринт 1»' }),
      );
      expect(onOpenIssue).not.toHaveBeenCalled();
    });
  });
});
