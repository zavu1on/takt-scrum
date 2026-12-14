import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JSONContent } from '@tiptap/react';
import { commentKeys, type IssueComment } from '@/entities/comment';
import { authorOf, commentEditFails, commentIsEdited, makeComment, textDoc } from '@/test/comments';
import { ThemeProvider } from '@/shared/lib/theme';
import { Toaster } from '@/shared/ui/sonner';
import { server } from '@/test/server';
import { EditCommentForm } from './edit-comment-form';

const ANNA = authorOf('Анна', '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a11');
const ORG = '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d';

function renderForm(comment: IssueComment) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const key = commentKeys.list(ORG, 'TKT', 'TKT-1');
  queryClient.setQueryData(key, [comment]);
  const onDone = vi.fn<() => void>();
  render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <EditCommentForm
          comment={comment}
          organizationId={ORG}
          projectKey="TKT"
          issueKey="TKT-1"
          candidates={[]}
          onDone={onDone}
        />
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return {
    onDone,
    cached: () => queryClient.getQueryData<IssueComment[]>(key)?.[0],
    editor: () => screen.getByRole('textbox', { name: 'Изменить комментарий' }),
  };
}

describe('EditCommentForm', () => {
  it('starts with the text of the comment, and «Сохранить» sends the new text and updates the cache', async () => {
    const comment = makeComment({ author: ANNA, body: textDoc('Проверить логи') });
    const bodies: JSONContent[] = [];
    server.use(commentIsEdited([comment], (body) => bodies.push(body)));
    const form = renderForm(comment);
    const user = userEvent.setup();

    expect(form.editor()).toHaveTextContent('Проверить логи');
    await waitFor(() => expect(form.editor()).toHaveFocus());
    await user.keyboard(' ещё');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(form.onDone).toHaveBeenCalled());
    expect(JSON.stringify(bodies[0])).toContain('Проверить логи ещё');
    expect(form.cached()?.editedAt).not.toBeNull();
    expect(JSON.stringify(form.cached()?.body)).toContain('Проверить логи ещё');
  });

  it('saves on Ctrl+Enter', async () => {
    const comment = makeComment({ author: ANNA });
    const bodies: JSONContent[] = [];
    server.use(commentIsEdited([comment], (body) => bodies.push(body)));
    const form = renderForm(comment);
    const user = userEvent.setup();

    await user.click(form.editor());
    await user.keyboard('!{Control>}{Enter}{/Control}');

    await waitFor(() => expect(bodies).toHaveLength(1));
  });

  it('cancels on Esc and on «Отмена» without a request', async () => {
    const comment = makeComment({ author: ANNA });
    const bodies: JSONContent[] = [];
    server.use(commentIsEdited([comment], (body) => bodies.push(body)));
    const form = renderForm(comment);
    const user = userEvent.setup();

    await user.click(form.editor());
    await user.keyboard('!{Escape}');
    expect(form.onDone).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(form.onDone).toHaveBeenCalledTimes(2);
    expect(bodies).toHaveLength(0);
  });

  it('shows «Не удалось сохранить» and stays open with the typed text when the server fails', async () => {
    const comment = makeComment({ author: ANNA, body: textDoc('Текст') });
    server.use(commentEditFails(500));
    const form = renderForm(comment);
    const user = userEvent.setup();

    await waitFor(() => expect(form.editor()).toHaveFocus());
    await user.keyboard(' правка');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Не удалось сохранить')).toBeInTheDocument();
    expect(form.onDone).not.toHaveBeenCalled();
    expect(form.editor()).toHaveTextContent('Текст правка');
  });
});
