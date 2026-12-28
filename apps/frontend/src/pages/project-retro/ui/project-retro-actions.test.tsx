import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager } from '@tanstack/react-query';
import type { ProjectAccess } from '@takt/contracts';
import { delay, http, HttpResponse } from 'msw';
import { onTestFinished } from 'vitest';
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
import {
  makeRetro,
  makeRetroCard,
  retroCardAddFails,
  retroCardDeleteFails,
  retroCardIsAdded,
  retroCardIsDeleted,
  retroCardIsSaved,
  retroCardSaveFails,
  retroIs,
} from '@/test/retro';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const RETRO_URL = '*/api/organizations/:orgId/projects/:key/sprints/:sprintNumber/retro';
const CARDS_URL = `${RETRO_URL}/cards`;
const CARD_URL = `${CARDS_URL}/:cardId`;

function signedIn(retro = makeRetro(), access: ProjectAccess = LEAD_ACCESS) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    retroIs(retro),
  );
}

async function openBoard() {
  const view = renderWithProviders('/o/acme/p/TKT/sprints/1/retro');
  await screen.findByRole('heading', { level: 2, name: 'Ретро: Спринт 1' });
  return view;
}

/** Later reads of the retro never answer, so the board shows only what the client knows itself. */
const holdReads = () => server.use(http.get(RETRO_URL, () => delay('infinite')));

/** A server answer that waits until the test sends it. */
function lateAnswer() {
  let answer!: () => void;
  const answered = new Promise<void>((resolve) => (answer = resolve));
  return { answered, answer };
}

function comeBackToTheWindow() {
  onTestFinished(() => focusManager.setFocused(undefined));
  act(() => focusManager.setFocused(false));
  act(() => focusManager.setFocused(true));
}

const column = (name: string) => screen.getByRole('region', { name });

const cards = (name: string) => within(column(name)).queryAllByRole('listitem');

const newCardField = (name: string) =>
  within(column(name)).findByRole('textbox', { name: `Новая карточка: ${name}` });

const addButton = (name: string) => within(column(name)).getByRole('button', { name: 'Добавить' });

describe('ProjectRetroPage: a new card', () => {
  it('adds a card with Ctrl+Enter to the top of its column and keeps the empty field focused', async () => {
    const requests: unknown[] = [];
    signedIn(makeRetro({ cards: [makeRetroCard({ text: 'Мало тестов' })] }));
    server.use(retroCardIsAdded((request) => requests.push(request)));
    await openBoard();
    const field = await newCardField('Что мешало');
    holdReads();

    await userEvent.type(field, 'Долгие сборки');
    expect(within(column('Что мешало')).getByText('13 / 500')).toBeInTheDocument();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');

    await waitFor(() => expect(cards('Что мешало')).toHaveLength(2));
    expect(cards('Что мешало')[0]).toHaveTextContent('Долгие сборки');
    await waitFor(() => expect(field).toHaveValue(''));
    expect(field).toHaveFocus();
    expect(requests).toEqual([{ column: 'went_wrong', text: 'Долгие сборки' }]);
  });

  it('sends nothing while the field holds only spaces', async () => {
    const requests: unknown[] = [];
    signedIn();
    server.use(retroCardIsAdded((request) => requests.push(request)));
    await openBoard();
    const field = await newCardField('Что мешало');
    expect(addButton('Что мешало')).toBeDisabled();

    await userEvent.type(field, '   {Enter}  ');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    await userEvent.keyboard('{Meta>}{Enter}{/Meta}');

    expect(addButton('Что мешало')).toBeDisabled();
    expect(requests).toEqual([]);
  });

  it('adds a card with the button and returns the focus to the field', async () => {
    signedIn();
    server.use(retroCardIsAdded());
    await openBoard();
    const field = await newCardField('Что было хорошо');
    holdReads();

    await userEvent.type(field, 'Быстрые ревью');
    await userEvent.click(addButton('Что было хорошо'));

    await waitFor(() => expect(cards('Что было хорошо')).toHaveLength(1));
    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toHaveValue('');
  });

  it('sends a card once while the request runs, and not during an IME composition', async () => {
    let requests = 0;
    signedIn();
    server.use(
      http.post(CARDS_URL, () => {
        requests += 1;
        return delay('infinite');
      }),
    );
    await openBoard();
    const field = await newCardField('Что мешало');
    await userEvent.type(field, 'Долгие сборки');

    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true, isComposing: true });
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(addButton('Что мешало')).toBeDisabled());
    await userEvent.keyboard('{Control>}{Enter}{/Control}');

    expect(requests).toBe(1);
    expect(field).toHaveAttribute('readonly');
    expect(field).toHaveValue('Долгие сборки');
  });

  it('does not take the focus from another column when the answer comes late', async () => {
    const { answered, answer } = lateAnswer();
    signedIn();
    server.use(
      http.post(CARDS_URL, async () => {
        await answered;
        return HttpResponse.json(makeRetroCard({ text: 'Долгие сборки' }), { status: 201 });
      }),
    );
    await openBoard();
    const field = await newCardField('Что мешало');
    const other = await newCardField('Что попробуем');
    holdReads();
    await userEvent.type(field, 'Долгие сборки{Control>}{Enter}{/Control}');
    await userEvent.click(other);

    answer();

    await waitFor(() => expect(field).toHaveValue(''));
    expect(other).toHaveFocus();
  });

  it.each([
    [500, undefined, 'Не удалось добавить карточку'],
    [
      409,
      'RETRO_CARD_LIMIT_REACHED',
      'В ретро уже 200 карточек. Удалите лишние, чтобы добавить новую',
    ],
  ])('keeps the text and says why the server answered %i', async (status, code, message) => {
    signedIn();
    server.use(retroCardAddFails(status, code));
    await openBoard();
    const field = await newCardField('Что мешало');

    await userEvent.type(field, 'Долгие сборки{Control>}{Enter}{/Control}');

    expect(await within(column('Что мешало')).findByRole('alert')).toHaveTextContent(message);
    expect(field).toHaveValue('Долгие сборки');
    expect(within(column('Что попробуем')).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the cards of others on the return to the window and keeps the draft', async () => {
    signedIn();
    await openBoard();
    const field = await newCardField('Что попробуем');
    await userEvent.type(field, 'Кэш сборки');
    server.use(retroIs(makeRetro({ cards: [makeRetroCard({ text: 'Долгие сборки' })] })));

    comeBackToTheWindow();

    expect(await within(column('Что мешало')).findByText('Долгие сборки')).toBeInTheDocument();
    expect(field).toHaveValue('Кэш сборки');
  });

  it('does not lose a new card to a read that started before it', async () => {
    const { answered, answer } = lateAnswer();
    let oldReadStarted = false;
    let oldReadEnded = false;
    signedIn();
    server.use(retroCardIsAdded());
    await openBoard();
    const field = await newCardField('Что мешало');
    server.use(
      http.get(
        RETRO_URL,
        async () => {
          oldReadStarted = true;
          await answered;
          oldReadEnded = true;
          return HttpResponse.json(makeRetro());
        },
        { once: true },
      ),
    );
    comeBackToTheWindow();
    await waitFor(() => expect(oldReadStarted).toBe(true));
    holdReads();

    await userEvent.type(field, 'Долгие сборки{Control>}{Enter}{/Control}');
    await waitFor(() => expect(cards('Что мешало')).toHaveLength(1));
    answer();
    await waitFor(() => expect(oldReadEnded).toBe(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(cards('Что мешало')).toHaveLength(1);
  });
});

// Created from the oldest: ids grow with time, as they do on the server.
const older = makeRetroCard({ text: 'Нет ревью' });
const mine = makeRetroCard({ text: 'Долгие сборки', canEdit: true, canDelete: true });
const newer = makeRetroCard({ text: 'Мало тестов' });

/** The own card stands between two cards of others. Cards go from the newest. */
const threeCards = () => makeRetro({ cards: [newer, mine, older] });

const editField = () => screen.getByRole('textbox', { name: 'Текст карточки' });

async function startEdit(text: string) {
  await userEvent.click(within(column('Что мешало')).getByRole('button', { name: 'Изменить' }));
  await userEvent.clear(editField());
  await userEvent.type(editField(), text);
}

const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('ProjectRetroPage: the edit of a card', () => {
  it('saves the new text in place of the card and returns the focus to «Изменить»', async () => {
    const saved: string[] = [];
    signedIn(threeCards());
    server.use(retroCardIsSaved(mine, (text) => saved.push(text)));
    await openBoard();
    await userEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    expect(editField()).toHaveValue('Долгие сборки');
    expect(editField()).toHaveFocus();
    holdReads();

    await userEvent.clear(editField());
    await userEvent.type(editField(), 'Сборка идёт 40 минут');
    await press('Сохранить');

    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Текст карточки' })).toBeNull(),
    );
    expect(cards('Что мешало')[1]).toHaveTextContent('Сборка идёт 40 минут');
    expect(cards('Что мешало')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Изменить' })).toHaveFocus();
    expect(saved).toEqual(['Сборка идёт 40 минут']);
  });

  it('cancels with Esc without a request and keeps the old text', async () => {
    const saved: string[] = [];
    signedIn(threeCards());
    server.use(retroCardIsSaved(mine, (text) => saved.push(text)));
    await openBoard();

    await startEdit('Другое');
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('textbox', { name: 'Текст карточки' })).not.toBeInTheDocument();
    expect(cards('Что мешало')[1]).toHaveTextContent('Долгие сборки');
    expect(screen.getByRole('button', { name: 'Изменить' })).toHaveFocus();
    expect(saved).toEqual([]);
  });

  it.each(['Control', 'Meta'])('saves with %s+Enter', async (modifier) => {
    const saved: string[] = [];
    signedIn(threeCards());
    server.use(retroCardIsSaved(mine, (text) => saved.push(text)));
    await openBoard();

    await startEdit('Мало ревью');
    await userEvent.keyboard(`{${modifier}>}{Enter}{/${modifier}}`);

    await waitFor(() => expect(saved).toEqual(['Мало ревью']));
  });

  it('gives no action on a card that the user may neither edit nor delete', async () => {
    signedIn(makeRetro({ cards: [newer] }));
    await openBoard();
    await newCardField('Что мешало');

    expect(within(cards('Что мешало')[0]!).queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps the field and its text after a failed save', async () => {
    signedIn(threeCards());
    server.use(retroCardSaveFails(500));
    await openBoard();

    await startEdit('Мало ревью');
    await press('Сохранить');

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось сохранить карточку');
    expect(editField()).toHaveValue('Мало ревью');
  });

  it('says that the card is deleted, and drops it when the field closes', async () => {
    signedIn(threeCards());
    server.use(retroCardSaveFails(404, 'RETRO_CARD_NOT_FOUND'));
    await openBoard();
    await startEdit('Мало ревью');
    server.use(retroIs(makeRetro({ cards: [newer, older] })));

    await press('Сохранить');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Карточку удалили, поэтому изменения не сохранены',
    );
    expect(editField()).toHaveValue('Мало ревью');
    expect(cards('Что мешало')).toHaveLength(3);

    await press('Отмена');

    expect(cards('Что мешало')).toHaveLength(2);
    expect(screen.queryByText('Долгие сборки')).not.toBeInTheDocument();
    expect(columnHeading()).toHaveFocus();
  });

  it('does not take the focus from a new card when the save answers late', async () => {
    const { answered, answer } = lateAnswer();
    signedIn(threeCards());
    server.use(
      http.patch(CARD_URL, async () => {
        await answered;
        return HttpResponse.json({ ...mine, text: 'Мало ревью' });
      }),
    );
    await openBoard();
    const other = await newCardField('Что попробуем');
    await startEdit('Мало ревью');
    holdReads();
    await press('Сохранить');
    await userEvent.click(other);

    answer();

    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Текст карточки' })).not.toBeInTheDocument(),
    );
    expect(other).toHaveFocus();
  });

  it('keeps the field in its place when a read on the return no longer has the card', async () => {
    signedIn(threeCards());
    await openBoard();
    await startEdit('Мало ревью');
    let reads = 0;
    server.use(
      http.get(RETRO_URL, () => {
        reads += 1;
        return HttpResponse.json(makeRetro({ cards: [newer, older] }));
      }),
    );

    comeBackToTheWindow();
    await waitFor(() => expect(reads).toBe(1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(editField()).toHaveValue('Мало ревью');
    expect(within(cards('Что мешало')[1]!).getByRole('textbox')).toBe(editField());
    expect(cards('Что мешало')).toHaveLength(3);
  });

  it('saves once while the request runs, and not during an IME composition', async () => {
    let requests = 0;
    signedIn(threeCards());
    server.use(
      http.patch(CARD_URL, () => {
        requests += 1;
        return delay('infinite');
      }),
    );
    await openBoard();
    await startEdit('Мало ревью');

    fireEvent.keyDown(editField(), { key: 'Enter', ctrlKey: true, isComposing: true });
    fireEvent.keyDown(editField(), { key: 'Escape', isComposing: true });
    fireEvent.keyDown(editField(), { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(editField(), { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Отмена' })).toBeDisabled());
    await userEvent.keyboard('{Control>}{Enter}{/Control}{Escape}');

    expect(requests).toBe(1);
    expect(editField()).toHaveValue('Мало ревью');
  });
});

const dialog = () => screen.findByRole('alertdialog', { name: 'Удалить карточку?' });

async function askToDelete() {
  await userEvent.click(within(column('Что мешало')).getByRole('button', { name: 'Удалить' }));
  return dialog();
}

const confirmDelete = async () =>
  userEvent.click(within(await askToDelete()).getByRole('button', { name: 'Удалить' }));

const columnHeading = () => screen.getByRole('heading', { level: 3, name: 'Что мешало' });

describe('ProjectRetroPage: the removal of a card', () => {
  it('lets a Lead delete the card of another member after a confirmation', async () => {
    const deleted: string[] = [];
    const theirs = makeRetroCard({ text: 'Долгие сборки', canDelete: true });
    signedIn(makeRetro({ cards: [theirs] }));
    server.use(retroCardIsDeleted((id) => deleted.push(id)));
    await openBoard();
    await newCardField('Что мешало');
    expect(screen.queryByRole('button', { name: 'Изменить' })).not.toBeInTheDocument();
    holdReads();

    await confirmDelete();

    await waitFor(() => expect(cards('Что мешало')).toHaveLength(0));
    expect(within(column('Что мешало')).getByText('0')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => expect(columnHeading()).toHaveFocus());
    expect(deleted).toEqual([theirs.id]);
  });

  it('keeps the card when the user takes the confirmation back', async () => {
    const deleted: string[] = [];
    signedIn(threeCards());
    server.use(retroCardIsDeleted((id) => deleted.push(id)));
    await openBoard();

    await userEvent.click(within(await askToDelete()).getByRole('button', { name: 'Отмена' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(cards('Что мешало')).toHaveLength(3);
    expect(deleted).toEqual([]);
  });

  it('drops a card that someone else has already deleted, without an error', async () => {
    signedIn(threeCards());
    server.use(retroCardDeleteFails(404, 'RETRO_CARD_NOT_FOUND'));
    await openBoard();
    await newCardField('Что мешало');
    holdReads();

    await confirmDelete();

    await waitFor(() => expect(cards('Что мешало')).toHaveLength(2));
    expect(screen.queryByText('Долгие сборки')).not.toBeInTheDocument();
    expect(screen.queryByText('Не удалось удалить карточку')).not.toBeInTheDocument();
    await waitFor(() => expect(columnHeading()).toHaveFocus());
  });

  it('keeps the card and says so after another failure', async () => {
    signedIn(threeCards());
    server.use(retroCardDeleteFails(500));
    await openBoard();

    await confirmDelete();

    expect(await screen.findByText('Не удалось удалить карточку')).toBeInTheDocument();
    expect(cards('Что мешало')).toHaveLength(3);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });
});

/**
 * Opens sprint 1 and then sprint 2, so both retros are cached. No later read answers, so the
 * board of sprint 1 can come only from the cache after the jump back.
 */
async function openSecondAfterFirst() {
  const first = makeRetro({ cards: [makeRetroCard({ text: 'Нет ревью' })] });
  const second = makeRetro({
    sprint: { number: 2, name: 'Спринт 2' },
    cards: [makeRetroCard({ text: 'Мало тестов', canEdit: true })],
  });
  signedIn(first);
  const { router } = await openBoard();
  server.use(
    http.get(RETRO_URL, ({ params }) =>
      HttpResponse.json(params.sprintNumber === '2' ? second : first),
    ),
  );
  await act(() => router.navigate('/o/acme/p/TKT/sprints/2/retro'));
  await screen.findByRole('heading', { level: 2, name: 'Ретро: Спринт 2' });
  holdReads();
  const jumpBack = async () => {
    await act(() => router.navigate(-1));
    expect(screen.getByRole('heading', { level: 2, name: 'Ретро: Спринт 1' })).toBeVisible();
  };
  return { jumpBack };
}

describe('ProjectRetroPage: a history jump to the retro of another sprint', () => {
  it('does not carry the draft of a new card to that board', async () => {
    const { jumpBack } = await openSecondAfterFirst();
    await userEvent.type(await newCardField('Что мешало'), 'Долгие сборки');

    await jumpBack();

    expect(await newCardField('Что мешало')).toHaveValue('');
  });

  it('does not carry an open edit field and its card to that board', async () => {
    const { jumpBack } = await openSecondAfterFirst();
    await newCardField('Что мешало');
    await startEdit('Мало ревью');

    await jumpBack();

    expect(screen.queryByRole('textbox', { name: 'Текст карточки' })).not.toBeInTheDocument();
    expect(screen.queryByText('Мало тестов')).not.toBeInTheDocument();
    expect(cards('Что мешало')).toHaveLength(1);
  });
});
