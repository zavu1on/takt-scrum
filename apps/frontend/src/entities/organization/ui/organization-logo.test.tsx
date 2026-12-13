import { render, screen } from '@testing-library/react';
import { OrganizationLogo } from './organization-logo';

describe('OrganizationLogo', () => {
  it('shows the initials of the name when there is no logo', () => {
    render(<OrganizationLogo organization={{ name: 'Acme Corp', logoUrl: null }} />);
    expect(screen.getByRole('img', { name: 'Acme Corp' })).toHaveTextContent('AC');
  });

  it('shows one letter for a one-word name', () => {
    render(<OrganizationLogo organization={{ name: 'beta', logoUrl: null }} />);
    expect(screen.getByRole('img', { name: 'beta' })).toHaveTextContent('B');
  });

  it('shows the logo image when there is one', () => {
    render(
      <OrganizationLogo organization={{ name: 'Acme', logoUrl: '/api/organization-logos/1' }} />,
    );
    expect(screen.getByRole('img', { name: 'Acme' })).toHaveAttribute(
      'src',
      '/api/organization-logos/1',
    );
  });
});
