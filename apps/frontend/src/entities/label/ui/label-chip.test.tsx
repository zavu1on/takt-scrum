import { render, screen } from '@testing-library/react';
import { LabelChip } from './label-chip';

describe('LabelChip', () => {
  it('shows the label name on the background of its color', () => {
    render(<LabelChip label={{ name: 'backend', color: 'teal' }} />);

    const chip = screen.getByText('backend');
    expect(chip).toHaveClass('bg-label-teal');
  });
});
