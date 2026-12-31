import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { server } from '@/test/server';
import { issueSearchFails, issueSearchIs, makeSearchResult } from '@/test/issues';
import { makeOrganizationItem, organizationsAre } from '@/test/organizations';
import { IssueSearch } from './issue-search';

const ACME = makeOrganizationItem({ slug: 'acme' });

const TKT_1 = makeSearchResult({ key: 'TKT-1', title: 'Падает вход' });
const WEB_1 = makeSearchResult({
  key: 'WEB-1',
  title: 'Страница входа',
  project: { key: 'WEB', name: 'Сайт' },
});

function Page() {
  return (
    <>
      <IssueSearch />
      <output aria-label="Адрес">{useLocation().pathname}</output>
    </>
  );
}

function renderSearch() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/o/acme/projects']}>
        <Routes>
          <Route path="/o/:orgSlug/*" element={<Page />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const field = () => screen.findByRole('combobox', { name: 'Поиск задач' });

describe('IssueSearch', () => {
  beforeEach(() => {
    server.use(organizationsAre([ACME]));
  });

  it('reports a collapsed list and points at no list until the results are shown', async () => {
    server.use(issueSearchIs([TKT_1]));
    renderSearch();
    const input = await field();
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).not.toHaveAttribute('aria-controls');

    await userEvent.type(input, 'вход');
    const list = await screen.findByRole('listbox');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(input).toHaveAttribute('aria-controls', list.id);

    await userEvent.keyboard('{Escape}');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).not.toHaveAttribute('aria-controls');
  });

  it('lists the found issues while typing, without Enter', async () => {
    server.use(issueSearchIs([TKT_1, WEB_1]));
    renderSearch();

    await userEvent.type(await field(), 'вход');
    expect(await screen.findByRole('option', { name: 'TKT-1 Падает вход · Takt' })).toBeVisible();
    expect(screen.getByRole('option', { name: 'WEB-1 Страница входа · Сайт' })).toBeVisible();
  });

  it('says that nothing is found for an empty answer', async () => {
    server.use(issueSearchIs([]));
    renderSearch();

    await userEvent.type(await field(), 'zzz');

    expect(await screen.findByText('Ничего не найдено')).toBeVisible();
  });

  it('says that the search failed for a server error', async () => {
    server.use(issueSearchFails(500));
    renderSearch();

    await userEvent.type(await field(), 'вход');

    expect(await screen.findByText('Не удалось выполнить поиск')).toBeVisible();
  });

  it('hides the list after the field is cleared', async () => {
    server.use(issueSearchIs([TKT_1, WEB_1]));
    renderSearch();
    const input = await field();
    await userEvent.type(input, 'вход');
    await screen.findByRole('option', { name: /TKT-1/ });

    await userEvent.clear(input);

    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(screen.queryByText('Ничего не найдено')).not.toBeInTheDocument();
  });

  it('sends no request for a text of spaces', async () => {
    const asked: (string | null)[] = [];
    server.use(issueSearchIs([TKT_1], (q) => asked.push(q)));
    renderSearch();

    await userEvent.type(await field(), '   ');
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(asked).toEqual([]);
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  describe('opening an issue', () => {
    async function searchBy(text: string, results = [TKT_1, WEB_1]) {
      server.use(issueSearchIs(results));
      renderSearch();
      const input = await field();
      await userEvent.type(input, text);
      await screen.findByRole('option', { name: /TKT-1/ });
      return input;
    }

    it('opens the clicked issue, clears the field and hides the list', async () => {
      const input = await searchBy('вход');

      await userEvent.click(screen.getByRole('option', { name: /WEB-1/ }));

      expect(screen.getByLabelText('Адрес')).toHaveTextContent('/o/acme/p/WEB/issues/WEB-1');
      expect(input).toHaveValue('');
      expect(screen.queryByRole('option')).not.toBeInTheDocument();
    });

    it('opens the second result on arrow down and Enter', async () => {
      await searchBy('вход');

      await userEvent.keyboard('{ArrowDown}{Enter}');

      expect(screen.getByLabelText('Адрес')).toHaveTextContent('/o/acme/p/WEB/issues/WEB-1');
    });

    it('opens the first result on Enter right after typing', async () => {
      await searchBy('tkt-1', [TKT_1]);

      await userEvent.keyboard('{Enter}');

      expect(screen.getByLabelText('Адрес')).toHaveTextContent('/o/acme/p/TKT/issues/TKT-1');
    });

    it('selects the first result of a new query after an issue was opened by click', async () => {
      server.use(issueSearchIs([WEB_1]));
      renderSearch();
      const input = await field();
      await userEvent.type(input, 'вход');
      await userEvent.click(await screen.findByRole('option', { name: /WEB-1/ }));
      server.use(issueSearchIs([TKT_1]));
      await new Promise((resolve) => setTimeout(resolve, 400));

      await userEvent.type(input, 'tkt-1', { delay: 20 });
      expect(await screen.findByRole('option', { name: /TKT-1/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await userEvent.keyboard('{Enter}');

      expect(screen.getByLabelText('Адрес')).toHaveTextContent('/o/acme/p/TKT/issues/TKT-1');
    });

    it('does not open a result of the previous text when Enter comes before the new answer', async () => {
      await searchBy('вход');

      await userEvent.type(screen.getByRole('combobox', { name: 'Поиск задач' }), 'x{Enter}');

      expect(screen.getByLabelText('Адрес')).toHaveTextContent('/o/acme/projects');
    });

    it('hides the list on Esc and keeps the text', async () => {
      const input = await searchBy('вход');

      await userEvent.keyboard('{Escape}');

      expect(screen.queryByRole('option')).not.toBeInTheDocument();
      expect(input).toHaveValue('вход');
    });
  });
});
