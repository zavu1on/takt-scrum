import { render, screen } from '@testing-library/react';
import { INVITATION_STATUSES } from '@takt/contracts';
import { InvitationStatusBadge } from './invitation-status-badge';

describe('InvitationStatusBadge', () => {
  it.each([
    ['pending', 'Ожидает'],
    ['accepted', 'Принято'],
    ['declined', 'Отклонено'],
    ['revoked', 'Отозвано'],
    ['expired', 'Истекло'],
  ] as const)('names the status %s', (status, label) => {
    render(<InvitationStatusBadge status={status} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('knows every status of the contract', () => {
    expect(INVITATION_STATUSES).toHaveLength(5);
  });
});
