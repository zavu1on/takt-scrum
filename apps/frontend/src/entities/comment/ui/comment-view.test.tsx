import { render, screen, within } from '@testing-library/react';
import { authorOf, makeComment, textDoc } from '@/test/comments';
import { CommentView } from './comment-view';

const VERA_ID = '5b1d2f3c-7a8e-4b9f-8c1d-2e3f4a5b6c7d';

describe('CommentView', () => {
  it('shows the author, the time and the text, and no mark for an unedited comment', () => {
    render(
      <CommentView
        comment={makeComment({
          author: authorOf('Анна', VERA_ID),
          body: textDoc('Проверить логи'),
          createdAt: '2026-01-15T10:30:00.000Z',
        })}
      />,
    );
    const item = screen.getByRole('article');
    expect(within(item).getByText('Анна')).toBeInTheDocument();
    expect(within(item).getByRole('time')).toHaveAttribute('datetime', '2026-01-15T10:30:00.000Z');
    expect(within(item).getByText('Проверить логи')).toBeInTheDocument();
    expect(within(item).queryByText('изменён')).not.toBeInTheDocument();
  });

  it('shows the mark «изменён» when the comment was edited', () => {
    render(<CommentView comment={makeComment({ editedAt: '2026-01-16T10:00:00.000Z' })} />);
    expect(screen.getByText('изменён')).toBeInTheDocument();
  });

  it('marks an author who left the organization', () => {
    render(<CommentView comment={makeComment({ author: authorOf('Вера', VERA_ID, true) })} />);
    expect(screen.getByText('Вера')).toBeInTheDocument();
    expect(screen.getByText('бывший участник')).toBeInTheDocument();
  });

  it('shows «Удалённый пользователь» when the author deleted the account', () => {
    render(<CommentView comment={makeComment({ author: null })} />);
    expect(screen.getByText('Удалённый пользователь')).toBeInTheDocument();
    expect(screen.queryByText('бывший участник')).not.toBeInTheDocument();
  });

  it('shows the actions and the replacement of the text that the caller gives', () => {
    render(
      <CommentView
        comment={makeComment({ body: textDoc('Старый текст') })}
        actions={<button type="button">Действие</button>}
        content={<p>Редактор</p>}
      />,
    );
    expect(screen.getByRole('button', { name: 'Действие' })).toBeInTheDocument();
    expect(screen.getByText('Редактор')).toBeInTheDocument();
    expect(screen.queryByText('Старый текст')).not.toBeInTheDocument();
  });
});
