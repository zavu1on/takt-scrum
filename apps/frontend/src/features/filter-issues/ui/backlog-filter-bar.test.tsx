import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { makeLabel } from '@/test/issues';
import { emptyBacklogFilter, type BacklogFilter } from '../model';
import { BacklogFilterBar, type BacklogFilterBarOptions } from './backlog-filter-bar';

const options: BacklogFilterBarOptions = {
  epics: [
    { id: 'epic-1', key: 'TKT-1', title: 'Онбординг' },
    { id: 'epic-2', key: 'TKT-2', title: 'Отчёты' },
  ],
  assignees: [
    { userId: 'anna', name: 'Анна', avatarUrl: null },
    { userId: 'vera', name: 'Вера', avatarUrl: null },
  ],
  labels: [makeLabel({ name: 'backend' }), makeLabel({ name: 'api' })],
};

let latest: BacklogFilter = emptyBacklogFilter();

function Harness({ initial = emptyBacklogFilter() }: { initial?: BacklogFilter }) {
  const [filter, setFilter] = useState(initial);
  latest = filter;
  return <BacklogFilterBar filter={filter} onChange={setFilter} options={options} />;
}

/** The options of the open list that are found by the given accessible names, in the given order. */
function optionsNamed(names: string[]) {
  return names.map((name) => screen.queryByRole('option', { name }));
}

/** Expects exactly these options: each is found by its accessible name, and no other is listed. */
const listedCount = () => screen.getAllByRole('option').length;

describe('BacklogFilterBar', () => {
  it('has a search field named by title and key', () => {
    render(<Harness />);
    expect(
      screen.getByRole('searchbox', { name: 'Поиск по названию и ключу' }),
    ).toBeInTheDocument();
  });

  it('offers no epic, the epics of the backlog, no assignee and the assignable members', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Эпик' }));
    expect(listedCount()).toBe(['Без эпика', 'TKT-1 Онбординг', 'TKT-2 Отчёты'].length);
    expect(optionsNamed(['Без эпика', 'TKT-1 Онбординг', 'TKT-2 Отчёты'])).not.toContain(null);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Исполнитель' }));
    expect(listedCount()).toBe(['Без исполнителя', 'Анна', 'Вера'].length);
    expect(optionsNamed(['Без исполнителя', 'Анна', 'Вера'])).not.toContain(null);
  });

  it('offers the labels of the project', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Метка' }));
    expect(listedCount()).toBe(['backend', 'api'].length);
    expect(optionsNamed(['backend', 'api'])).not.toContain(null);
  });

  it('offers the four types and the four priorities', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Тип' }));
    expect(listedCount()).toBe(['Epic', 'Story', 'Task', 'Bug'].length);
    expect(optionsNamed(['Epic', 'Story', 'Task', 'Bug'])).not.toContain(null);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Приоритет' }));
    expect(listedCount()).toBe(['Срочный', 'Высокий', 'Средний', 'Низкий'].length);
    expect(optionsNamed(['Срочный', 'Высокий', 'Средний', 'Низкий'])).not.toContain(null);
  });

  it('keeps the list open while two values are chosen and counts them', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Тип' }));
    await userEvent.click(screen.getByRole('option', { name: 'Bug' }));
    await userEvent.click(screen.getByRole('option', { name: 'Story' }));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(latest.types).toEqual(['bug', 'story']);
    expect(screen.getByRole('button', { name: 'Тип · 2' })).toBeInTheDocument();
    expect(within(screen.getByRole('option', { name: /Bug/ })).getByText('Выбрано')).toBeVisible();
  });

  it('removes a value that is chosen again', async () => {
    render(<Harness initial={{ ...emptyBacklogFilter(), types: ['bug'] }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Тип · 1' }));
    await userEvent.click(screen.getByRole('option', { name: /Bug/ }));
    expect(latest.types).toEqual([]);
    expect(screen.getByRole('button', { name: 'Тип' })).toBeInTheDocument();
  });

  it('toggles the readiness filter and tells the state by aria-pressed', async () => {
    render(<Harness />);
    const toggle = screen.getByRole('button', { name: 'Готово к спринту' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(latest.ready).toBe(true);
  });

  it('writes the typed search text', async () => {
    render(<Harness />);
    await userEvent.type(screen.getByRole('searchbox'), 'вход');
    expect(latest.query).toBe('вход');
  });

  it('shows the reset button only while a filter is active and clears everything', async () => {
    render(<Harness />);
    expect(screen.queryByRole('button', { name: 'Сбросить фильтры' })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole('searchbox'), 'вход');
    await userEvent.click(screen.getByRole('button', { name: 'Готово к спринту' }));
    await userEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(latest).toEqual(emptyBacklogFilter());
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Сбросить фильтры' })).not.toBeInTheDocument();
  });
});
