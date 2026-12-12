import { fireEvent, render, screen } from '@testing-library/react';
import { UserAvatar } from '../index';

const ANNA_ID = '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a11';

describe('UserAvatar', () => {
  it('shows the initials of the first two words and the user name as the accessible name', () => {
    render(<UserAvatar user={{ id: ANNA_ID, name: 'Анна Ковалёва', avatarUrl: null }} />);
    const avatar = screen.getByRole('img', { name: 'Анна Ковалёва' });
    expect(avatar).toHaveTextContent('АК');
  });

  it('shows one letter for a single-word name', () => {
    render(<UserAvatar user={{ id: ANNA_ID, name: 'boris-dev', avatarUrl: null }} />);
    expect(screen.getByRole('img', { name: 'boris-dev' })).toHaveTextContent('B');
  });

  it('uses the same background colour for the same user id on two renders', () => {
    const user = { id: ANNA_ID, name: 'Анна Ковалёва', avatarUrl: null };
    const first = render(<UserAvatar user={user} />);
    const firstColor = first.getByText('АК').className;
    first.unmount();
    const second = render(<UserAvatar user={user} />);
    expect(second.getByText('АК').className).toBe(firstColor);
    expect(firstColor).toMatch(/bg-avatar-[1-8]/);
  });

  it('picks the palette colour by the id, so other ids can differ', () => {
    const colors = new Set(
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => {
        const view = render(<UserAvatar user={{ id, name: 'Иван', avatarUrl: null }} />);
        const cls = view.getByText('И').className;
        view.unmount();
        return cls;
      }),
    );
    expect(colors.size).toBeGreaterThan(1);
  });

  it('shows the photo as an image named after the user when there is an address', () => {
    render(
      <UserAvatar user={{ id: ANNA_ID, name: 'Анна Ковалёва', avatarUrl: '/api/avatars/abc' }} />,
    );
    const image = screen.getByRole('img', { name: 'Анна Ковалёва' });
    expect(image).toHaveAttribute('src', '/api/avatars/abc');
    expect(screen.queryByText('АК')).not.toBeInTheDocument();
  });

  it('falls back to the initials when the photo does not load', () => {
    render(
      <UserAvatar user={{ id: ANNA_ID, name: 'Анна Ковалёва', avatarUrl: '/api/avatars/gone' }} />,
    );
    fireEvent.error(screen.getByRole('img', { name: 'Анна Ковалёва' }));
    expect(screen.getByRole('img', { name: 'Анна Ковалёва' })).toHaveTextContent('АК');
  });
});
