import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager, type QueryClient } from '@tanstack/react-query';
import type { RetroCard } from '@takt/contracts';
import { http, HttpResponse } from 'msw';
import { onTestFinished, vi } from 'vitest';
import { liveEventSources } from '@/test/event-source';
import { holdReads } from '@/test/held-reads';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  LEAD_ACCESS,
  makeProject,
  projectDetailIs,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { makeRetro, makeRetroCard } from '@/test/retro';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const RETRO_URL = '*/api/organizations/:orgId/projects/:key/sprints/:sprintNumber/retro';

/** Signs in and serves a retro whose cards the test changes, as another member would. */
function signedIn(cards: RetroCard[] = []) {
  const served = { cards, reads: 0 };
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, LEAD_ACCESS),
    projectVisitsAccepted(),
    http.get(RETRO_URL, () => {
      served.reads += 1;
      return HttpResponse.json(makeRetro({ cards: served.cards }));
    }),
  );
  return served;
}

async function stream() {
  await waitFor(() => expect(liveEventSources()).toHaveLength(1));
  return liveEventSources()[0]!;
}

async function showPage(queryClient?: QueryClient) {
  renderWithProviders('/o/acme/p/TKT/sprints/1/retro', queryClient && { queryClient });
  await screen.findByRole('heading', { level: 2, name: 'Ретро: Спринт 1' });
}

/** Opens the retro and its stream, and waits for the read that follows the open. */
async function openRetro(served: { reads: number }) {
  await showPage();
  const source = await stream();
  const reads = served.reads;
  source.open();
  await waitFor(() => expect(served.reads).toBeGreaterThan(reads));
  return source;
}

const column = (name: string) => screen.getByRole('region', { name });

const cards = (name: string) => within(column(name)).queryAllByRole('listitem');

const newCardField = (name: string) =>
  within(column(name)).findByRole('textbox', { name: `Новая карточка: ${name}` });

const pause = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

describe('ProjectRetroPage: cards of other members', () => {
  it('shows a card that another member adds, changes and deletes', async () => {
    const served = signedIn();
    const source = await openRetro(served);
    expect(source.url).toMatch(/\/projects\/TKT\/updates$/);
    const card = makeRetroCard({ text: 'Долгие сборки' });

    served.cards = [card];
    source.send({ kind: 'retro' });
    await waitFor(() => expect(cards('Что мешало')[0]).toHaveTextContent('Долгие сборки'), {
      timeout: 1000,
    });

    served.cards = [{ ...card, text: 'Сборка идёт 40 минут' }];
    source.send({ kind: 'retro' });
    await waitFor(() => expect(cards('Что мешало')[0]).toHaveTextContent('Сборка идёт 40 минут'), {
      timeout: 1000,
    });

    served.cards = [];
    source.send({ kind: 'retro' });
    await waitFor(() => expect(cards('Что мешало')).toHaveLength(0), { timeout: 1000 });
    expect(within(column('Что мешало')).getByText('Карточек пока нет')).toBeInTheDocument();
  });
});

describe('ProjectRetroPage: a burst of messages', () => {
  it('lets the running read end and reads once more after it', async () => {
    const served = signedIn();
    const source = await openRetro(served);
    const held = holdReads(RETRO_URL, served, () => makeRetro({ cards: served.cards }));
    const reads = served.reads;

    served.cards = [makeRetroCard({ text: 'Долгие сборки' })];
    source.send({ kind: 'retro' });
    await waitFor(() => expect(served.reads).toBe(reads + 1));

    served.cards = [makeRetroCard({ text: 'Мало тестов' })];
    for (let message = 0; message < 3; message += 1) {
      source.send({ kind: 'retro' });
      await pause();
    }
    expect(served.reads).toBe(reads + 1);

    // The first answer reaches the screen, so its read was not cancelled.
    held.answer();
    await waitFor(() => expect(cards('Что мешало')[0]).toHaveTextContent('Долгие сборки'));
    await waitFor(() => expect(served.reads).toBe(reads + 2));

    held.answer();
    await waitFor(() => expect(cards('Что мешало')[0]).toHaveTextContent('Мало тестов'));
    await pause();
    expect(served.reads).toBe(reads + 2);
  });
});

describe('ProjectRetroPage: typed text and the changes of others', () => {
  it('keeps the draft of a new card and its focus when a card of another member appears', async () => {
    const served = signedIn();
    const source = await openRetro(served);
    const field = await newCardField('Что попробуем');
    await userEvent.type(field, 'Кэш сборки');

    served.cards = [makeRetroCard({ text: 'Долгие сборки' })];
    source.send({ kind: 'retro' });

    await waitFor(() => expect(cards('Что мешало')).toHaveLength(1));
    expect(field).toHaveValue('Кэш сборки');
    expect(field).toHaveFocus();
  });

  it('keeps the open edit field with its text when another member deletes the card', async () => {
    const card = makeRetroCard({ text: 'Мало тестов', canEdit: true, canDelete: true });
    const served = signedIn([card]);
    const source = await openRetro(served);
    await userEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    const field = screen.getByRole('textbox', { name: 'Текст карточки' });
    await userEvent.type(field, ' и ревью');

    served.cards = [];
    const reads = served.reads;
    source.send({ kind: 'retro' });
    await waitFor(() => expect(served.reads).toBeGreaterThan(reads));
    await pause();

    expect(field).toBeInTheDocument();
    expect(field).toHaveValue('Мало тестов и ревью');
    expect(field).toHaveFocus();
  });
});

describe('ProjectRetroPage: an own action and the changes of others', () => {
  it('reads after the own delete, which ends without an error and with the focus on the column', async () => {
    const card = makeRetroCard({ text: 'Мало тестов', canDelete: true });
    const served = signedIn([card]);
    const source = await openRetro(served);
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.delete(`${RETRO_URL}/cards/:cardId`, async () => {
        await answered;
        served.cards = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));
    const reads = served.reads;

    source.send({ kind: 'retro' });
    await pause();
    expect(served.reads).toBe(reads);

    answer();

    await waitFor(() => expect(cards('Что мешало')).toHaveLength(0));
    await waitFor(() =>
      expect(
        within(column('Что мешало')).getByRole('heading', { name: 'Что мешало' }),
      ).toHaveFocus(),
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Не удалось удалить карточку')).not.toBeInTheDocument();
  });
});

describe('ProjectRetroPage: without a connection', () => {
  it('shows no error, keeps the draft and shows the cards on the return to the window', async () => {
    const served = signedIn();
    await showPage();
    const field = await newCardField('Что попробуем');
    await userEvent.type(field, 'Кэш сборки');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => void vi.useRealTimers());
    // Every connection fails, so the stream never opens.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      (await stream()).fail();
      await act(() => vi.advanceTimersByTimeAsync(30_000));
    }

    served.cards = [makeRetroCard({ text: 'Долгие сборки' })];
    await pause();
    expect(cards('Что мешало')).toHaveLength(0);

    onTestFinished(() => focusManager.setFocused(undefined));
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));

    await waitFor(() => expect(cards('Что мешало')).toHaveLength(1));
    expect(field).toHaveValue('Кэш сборки');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
