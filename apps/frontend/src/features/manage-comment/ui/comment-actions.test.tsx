import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { commentKeys, type IssueComment } from '@/entities/comment';
import { authorOf, commentDeletionFails, commentIsDeleted, makeComment } from '@/test/comments';
import { ThemeProvider } from '@/shared/lib/theme';
import { Toaster } from '@/shared/ui/sonner';
import { server } from '@/test/server';
import { CommentActions } from './comment-actions';

const ANNA = authorOf('Анна', '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a11');
const ORG = '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d';

function renderActions(comments: IssueComment[]) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const key = commentKeys.list(ORG, 'TKT', 'TKT-1');
  queryClient.setQueryData(key, comments);
  const onEdit = vi.fn<() => void>();
  render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <CommentActions
          comment={comments[0]!}
          organizationId={ORG}
          projectKey="TKT"
          issueKey="TKT-1"
          onEdit={onEdit}
        />
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return { onEdit, cached: () => queryClient.getQueryData<IssueComment[]>(key) };
}

describe('CommentActions', () => {
  it('calls onEdit on «Изменить»', async () => {
    const actions = renderActions([makeComment({ author: ANNA })]);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Изменить' }));
    expect(actions.onEdit).toHaveBeenCalledTimes(1);
  });

  it('asks «Удалить комментарий?» and removes the comment from the list after 204', async () => {
    const comments = [makeComment({ author: ANNA }), makeComment({ author: ANNA })];
    const deleted: string[] = [];
    server.use(commentIsDeleted((id) => deleted.push(id)));
    const actions = renderActions(comments);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Удалить' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Удалить комментарий?' });
    expect(deleted).toHaveLength(0);
    await user.click(
      // The button of the dialog, not the one of the comment, which is hidden behind it.
      screen.getAllByRole('button', { name: 'Удалить' }).find((button) => dialog.contains(button))!,
    );

    await waitFor(() => expect(actions.cached()).toHaveLength(1));
    expect(deleted).toEqual([comments[0]!.id]);
    expect(actions.cached()?.[0]?.id).toBe(comments[1]!.id);
  });

  it('does not delete when the confirmation is cancelled', async () => {
    const deleted: string[] = [];
    server.use(commentIsDeleted((id) => deleted.push(id)));
    const actions = renderActions([makeComment({ author: ANNA })]);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Удалить' }));
    await user.click(await screen.findByRole('button', { name: 'Отмена' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(deleted).toHaveLength(0);
    expect(actions.cached()).toHaveLength(1);
  });

  it('shows «Не удалось удалить комментарий» and keeps the comment when the server fails', async () => {
    server.use(commentDeletionFails(500));
    const actions = renderActions([makeComment({ author: ANNA })]);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Удалить' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(
      screen.getAllByRole('button', { name: 'Удалить' }).find((button) => dialog.contains(button))!,
    );

    expect(await screen.findByText('Не удалось удалить комментарий')).toBeInTheDocument();
    expect(actions.cached()).toHaveLength(1);
  });
});
