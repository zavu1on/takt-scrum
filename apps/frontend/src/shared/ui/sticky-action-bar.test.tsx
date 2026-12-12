import { render, screen } from '@testing-library/react';
import { StickyActionBar } from './sticky-action-bar';

describe('StickyActionBar', () => {
  it('stays in the DOM but is inert and marked closed while closed', () => {
    render(
      <StickyActionBar open={false}>
        <button type="button">Save</button>
      </StickyActionBar>,
    );

    const bar = screen.getByText('Save').closest('[data-state]');
    expect(bar).toHaveAttribute('data-state', 'closed');
    expect(bar).toHaveAttribute('inert');
  });

  it('is interactive and marked open while open', () => {
    render(
      <StickyActionBar open>
        <button type="button">Save</button>
      </StickyActionBar>,
    );

    const bar = screen.getByRole('button', { name: 'Save' }).closest('[data-state]');
    expect(bar).toHaveAttribute('data-state', 'open');
    expect(bar).not.toHaveAttribute('inert');
  });
});
