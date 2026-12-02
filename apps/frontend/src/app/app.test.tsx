import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';

describe('app', () => {
  it('shows API status ok on the home page', async () => {
    server.use(http.get('*/api/health', () => HttpResponse.json({ status: 'ok', details: {} })));
    renderWithProviders('/');
    expect(await screen.findByText('API: ok')).toBeInTheDocument();
    expect(screen.getByTestId('api-status')).toBeInTheDocument();
  });

  it('shows the error state when health returns 500', async () => {
    server.use(http.get('*/api/health', () => new HttpResponse(null, { status: 500 })));
    renderWithProviders('/');
    expect(await screen.findByText('API: недоступен')).toBeInTheDocument();
  });

  it('renders NotFoundPage for an unknown route', () => {
    renderWithProviders('/no/such/page');
    expect(screen.getByRole('heading', { name: 'Страница не найдена' })).toBeInTheDocument();
  });

  it('ThemeToggle toggles the dark class on <html>', async () => {
    server.use(http.get('*/api/health', () => HttpResponse.json({ status: 'ok', details: {} })));
    renderWithProviders('/');
    const html = document.documentElement;
    expect(html).not.toHaveClass('dark');

    await userEvent.click(screen.getByRole('button', { name: /тема/i }));
    expect(html).not.toHaveClass('dark');
    await userEvent.click(screen.getByRole('button', { name: /тема/i }));
    expect(html).toHaveClass('dark');
  });
});
