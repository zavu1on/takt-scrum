import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { DeleteIssueDialog } from './delete-issue-dialog';

function renderDialog(isEpic: boolean) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DeleteIssueDialog
        open
        onOpenChange={() => {}}
        organizationId="org"
        projectKey="TKT"
        issueKey="TKT-2"
        title="Онбординг"
        isEpic={isEpic}
        onDeleted={() => {}}
      />
    </QueryClientProvider>,
  );
}

describe('DeleteIssueDialog', () => {
  it('names the issue and warns that it cannot be restored', () => {
    renderDialog(false);
    expect(screen.getByRole('alertdialog', { name: 'Удалить задачу TKT-2?' })).toBeInTheDocument();
    expect(screen.getByText('Онбординг')).toBeInTheDocument();
    expect(
      screen.getByText('Задача пропадёт из бэклога. Восстановить её нельзя'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Дочерние задачи/)).not.toBeInTheDocument();
  });

  it('adds the warning about the children for an epic', () => {
    renderDialog(true);
    expect(screen.getByText('Дочерние задачи останутся в бэклоге без эпика')).toBeInTheDocument();
  });
});
