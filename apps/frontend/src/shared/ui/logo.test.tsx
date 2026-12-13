import { render, screen } from '@testing-library/react';
import { Logo } from './logo';

describe('Logo', () => {
  it('has the accessible name "Takt" in the full variant', () => {
    render(<Logo />);

    expect(screen.getByRole('img', { name: 'Takt' })).toBeInTheDocument();
  });

  it('has the accessible name "Takt" in the mark variant', () => {
    render(<Logo variant="mark" />);

    expect(screen.getByRole('img', { name: 'Takt' })).toBeInTheDocument();
  });
});
