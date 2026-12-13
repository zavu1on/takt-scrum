import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { useState } from 'react';
import { server } from '@/test/server';
import { SlugField } from './slug-field';

const requested: string[] = [];

function availability(taken: Record<string, string | null>) {
  return http.get('*/api/organizations/slug-availability', ({ request }) => {
    const slug = new URL(request.url).searchParams.get('slug') ?? '';
    requested.push(slug);
    const suggestion = taken[slug];
    return HttpResponse.json(
      suggestion === undefined
        ? { slug, available: true, suggestion: null }
        : { slug, available: false, suggestion },
    );
  });
}

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <label htmlFor="slug">Адрес</label>
      <SlugField id="slug" value={value} onChange={setValue} />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  requested.length = 0;
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => vi.useRealTimers());

const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const pause = () => act(() => vi.advanceTimersByTimeAsync(300));

describe('SlugField', () => {
  it('asks the server only after a pause in typing and says «Проверяем…» meanwhile', async () => {
    server.use(availability({}));
    render(<Harness />);
    await user().type(screen.getByLabelText('Адрес'), 'acme');
    expect(screen.getByText('Проверяем…')).toBeInTheDocument();
    expect(requested).toEqual([]);

    await pause();
    expect(await screen.findByText('Адрес свободен')).toBeInTheDocument();
    expect(requested).toEqual(['acme']);
  });

  it('shows that the address is taken and puts the suggestion into the field on click', async () => {
    server.use(availability({ acme: 'acme-2' }));
    render(<Harness />);
    await user().type(screen.getByLabelText('Адрес'), 'acme');
    await pause();

    expect(await screen.findByText('Адрес acme занят')).toBeInTheDocument();
    await user().click(screen.getByRole('button', { name: 'Использовать acme-2' }));
    expect(screen.getByLabelText('Адрес')).toHaveValue('acme-2');
  });

  it('shows the format error and does not ask the server', async () => {
    server.use(availability({}));
    render(<Harness />);
    await user().type(screen.getByLabelText('Адрес'), 'Acme_Team');
    await pause();

    expect(screen.getByRole('alert')).toHaveTextContent(/латинские буквы, цифры и дефисы/);
    expect(screen.queryByText('Проверяем…')).not.toBeInTheDocument();
    expect(requested).toEqual([]);
  });
});
