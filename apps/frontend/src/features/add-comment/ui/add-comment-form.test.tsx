import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JSONContent } from '@tiptap/react';
import { commentKeys, type IssueComment } from '@/entities/comment';
import { authorOf, commentCreationFails, commentIsCreated, makeComment } from '@/test/comments';
import { server } from '@/test/server';
import { ThemeProvider } from '@/shared/lib/theme';
import { Toaster } from '@/shared/ui/sonner';
import { AddCommentForm } from './add-comment-form';

const ANNA = authorOf('Анна', '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a11');
const ORG = '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d';

function renderForm(existing: IssueComment[] = []) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const key = commentKeys.list(ORG, 'TKT', 'TKT-1');
  queryClient.setQueryData(key, existing);
  render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AddCommentForm organizationId={ORG} projectKey="TKT" issueKey="TKT-1" candidates={[]} />
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return {
    cached: () => queryClient.getQueryData<IssueComment[]>(key),
    editor: () => screen.getByRole('textbox', { name: 'Комментарий' }),
    send: () => screen.getByRole('button', { name: 'Отправить' }),
  };
}

describe('AddCommentForm', () => {
  it('keeps «Отправить» disabled and sends nothing on Ctrl+Enter while the editor is empty', async () => {
    const requests: JSONContent[] = [];
    server.use(commentIsCreated(ANNA, (body) => requests.push(body)));
    const form = renderForm();
    const user = userEvent.setup();

    expect(form.send()).toBeDisabled();
    await user.click(form.editor());
    await user.keyboard('{Control>}{Enter}{/Control}');

    expect(requests).toHaveLength(0);
  });

  it('sends the formatted text, puts the comment at the end of the list and clears the editor', async () => {
    const requests: JSONContent[] = [];
    server.use(commentIsCreated(ANNA, (body) => requests.push(body)));
    const form = renderForm([makeComment({ author: ANNA })]);
    const user = userEvent.setup();

    await user.click(form.editor());
    await user.keyboard('Готово к ');
    await user.click(screen.getByRole('button', { name: 'Жирный' }));
    await user.keyboard('ревью');
    await user.click(form.send());

    await waitFor(() => expect(form.cached()).toHaveLength(2));
    expect(JSON.stringify(requests[0])).toContain('"marks":[{"type":"bold"}]');
    expect(JSON.stringify(form.cached()?.[1]?.body)).toContain('ревью');
    await waitFor(() => expect(form.editor()).not.toHaveTextContent('Готово'));
    expect(form.send()).toBeDisabled();
  });

  it('sends on Ctrl+Enter and on Cmd+Enter', async () => {
    const requests: JSONContent[] = [];
    server.use(commentIsCreated(ANNA, (body) => requests.push(body)));
    const form = renderForm();
    const user = userEvent.setup();

    await user.click(form.editor());
    await user.keyboard('Первый{Control>}{Enter}{/Control}');
    await waitFor(() => expect(requests).toHaveLength(1));
    await waitFor(() => expect(form.editor()).not.toHaveTextContent('Первый'));
    await user.keyboard('Второй{Meta>}{Enter}{/Meta}');
    await waitFor(() => expect(requests).toHaveLength(2));
  });

  it('shows «Не удалось отправить комментарий» and keeps the text when the server fails', async () => {
    server.use(commentCreationFails(500));
    const form = renderForm();
    const user = userEvent.setup();

    await user.click(form.editor());
    await user.keyboard('Проверить логи');
    await user.click(form.send());

    expect(await screen.findByText('Не удалось отправить комментарий')).toBeInTheDocument();
    expect(form.editor()).toHaveTextContent('Проверить логи');
    expect(form.cached()).toHaveLength(0);
  });
});
