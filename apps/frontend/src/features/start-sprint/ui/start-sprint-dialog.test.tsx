import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider } from '@/shared/lib/theme';
import { makeIssue, makeSprint, makeSprintSection } from '@/test/issues';
import { StartSprintDialog } from './start-sprint-dialog';

const ORG_ID = '6f1c2a52-6a0e-4a3b-9d61-000000000001';
const WARNING = 'Оценка спринта превышает среднюю velocity на 20% и больше';

function setup(points: (1 | 2 | 3 | 5 | 8 | 13 | 21)[], velocity: number | null = null) {
  const section = makeSprintSection(
    makeSprint({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' }),
    points.map((storyPoints) => makeIssue({ storyPoints })),
  );
  const onOpenChange = vi.fn<(open: boolean) => void>();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <StartSprintDialog
          organizationId={ORG_ID}
          projectKey="TKT"
          section={section}
          velocity={velocity}
          open
          onOpenChange={onOpenChange}
        />
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return { user: userEvent.setup(), onOpenChange };
}

describe('StartSprintDialog', () => {
  it('shows the title, an empty goal, the dates of the sprint and the totals', () => {
    setup([5, 3]);
    const dialog = screen.getByRole('dialog', { name: 'Начать «Спринт 1»' });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByLabelText('Цель спринта')).toHaveValue('');
    expect(screen.getByLabelText('Начало')).toHaveValue('2027-01-04');
    expect(screen.getByLabelText('Конец')).toHaveValue('2027-01-17');
    expect(dialog).toHaveTextContent('2 задачи · 8 SP');
  });

  it('asks for a goal when it is empty', async () => {
    const { user } = setup([5]);
    await user.click(screen.getByRole('button', { name: 'Начать спринт' }));
    expect(await screen.findByText('Введите цель спринта')).toBeInTheDocument();
  });

  it('rejects an end before the start', async () => {
    const { user } = setup([5]);
    await user.type(screen.getByLabelText('Цель спринта'), 'Цель');
    const end = screen.getByLabelText('Конец');
    await user.clear(end);
    await user.type(end, '2027-01-03');
    await user.click(screen.getByRole('button', { name: 'Начать спринт' }));
    expect(
      await screen.findByText('Конец спринта не может быть раньше начала'),
    ).toBeInTheDocument();
  });

  it('limits the goal to 500 characters', () => {
    setup([5]);
    expect(screen.getByLabelText('Цель спринта')).toHaveAttribute('maxlength', '500');
  });

  it('asks the parent to close on Esc', async () => {
    const { user, onOpenChange } = setup([5]);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('warns at 24 SP with velocity 20 and keeps the submit enabled', () => {
    setup([21, 3], 20);
    expect(screen.getByText(WARNING)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Начать спринт' })).toBeEnabled();
  });

  it('does not warn at 23 SP with velocity 20', () => {
    setup([21, 2], 20);
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
  });

  it('does not warn without a velocity', () => {
    setup([21, 21], null);
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
  });
});
