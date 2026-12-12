import { render, screen } from '@testing-library/react';
import { Expandable } from './expandable';

describe('Expandable', () => {
  it('makes collapsed content inert so it can neither be focused nor read by assistive tech', () => {
    render(
      <Expandable open={false}>
        <button type="button">Inside</button>
      </Expandable>,
    );

    expect(screen.getByText('Inside').closest('[inert]')).not.toBeNull();
  });

  it('makes opened content reachable', () => {
    render(
      <Expandable open>
        <button type="button">Inside</button>
      </Expandable>,
    );

    expect(screen.getByRole('button', { name: 'Inside' }).closest('[inert]')).toBeNull();
  });
});
