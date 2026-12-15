import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { issueKeys } from '@/entities/issue';
import { makeIssue } from '@/test/issues';
import { BlockIssueForm } from './block-issue-form';

function renderForm(blocker: Parameters<typeof BlockIssueForm>[0]['blocker'] = null) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(issueKeys.backlog('org', 'TKT'), {
    sections: [
      {
        kind: 'backlog',
        issues: [makeIssue({ key: 'TKT-1', title: 'Текущая' }), makeIssue({ key: 'TKT-2' })],
      },
    ],
  });
  render(
    <QueryClientProvider client={queryClient}>
      <BlockIssueForm
        organizationId="org"
        projectKey="TKT"
        issueKey="TKT-1"
        blocker={blocker}
        onSaved={() => {}}
        onCancel={() => {}}
      />
    </QueryClientProvider>,
  );
}

describe('BlockIssueForm', () => {
  it('starts with an empty reason and a disabled «Сохранить»', () => {
    renderForm();
    expect(screen.getByRole('textbox', { name: 'Причина' })).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  });

  it('enables «Сохранить» once the reason has text, and counts the characters', async () => {
    renderForm();
    await userEvent.setup().type(screen.getByRole('textbox', { name: 'Причина' }), 'Ключи');
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeEnabled();
    expect(screen.getByText('5 / 500')).toBeInTheDocument();
  });

  it('starts with the current reason and blocking issue when it edits a blocker', async () => {
    renderForm({
      reason: 'Нужны ключи',
      blockingIssue: { id: 'x', key: 'TKT-9', title: 'Старая' },
    });
    expect(screen.getByRole('textbox', { name: 'Причина' })).toHaveValue('Нужны ключи');
    expect(
      screen.getByRole('combobox', { name: 'Блокирующая задача: TKT-9 Старая' }),
    ).toBeInTheDocument();
  });
});
