import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { makeLabel } from '@/test/issues';
import { emptyIssueFilter, type IssueFilter } from '../model';
import { BoardFilterBar } from './board-filter-bar';
import type { IssueFilterBarOptions } from './multi-filter';

const options: IssueFilterBarOptions = {
  epics: [{ id: 'epic-1', key: 'TKT-1', title: 'Онбординг' }],
  assignees: [
    { userId: 'anna', name: 'Анна', avatarUrl: null },
    { userId: 'vera', name: 'Вера', avatarUrl: null },
  ],
  labels: [makeLabel({ name: 'backend' }), makeLabel({ name: 'api' })],
};

let latest: IssueFilter = emptyIssueFilter();

function Harness({
  initial = emptyIssueFilter(),
  userId = 'anna',
}: {
  initial?: IssueFilter;
  userId?: string;
}) {
  const [filter, setFilter] = useState(initial);
  latest = filter;
  return (
    <BoardFilterBar filter={filter} onChange={setFilter} options={options} currentUserId={userId} />
  );
}

const avatars = () => screen.getByRole('toolbar', { name: 'Исполнитель' });
const avatar = (name: string) => within(avatars()).getByRole('button', { name });
const onlyMine = () => screen.getByRole('button', { name: 'Только мои' });
const optionNames = () => screen.getAllByRole('option').map((option) => option.textContent);

async function openList(name: string) {
  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByRole('button', { name }));
}

describe('BoardFilterBar', () => {
  it('offers the assignees as avatars and the types, epics and labels as lists', async () => {
    render(<Harness />);
    expect(within(avatars()).getAllByRole('button')).toEqual([
      avatar('Без исполнителя'),
      avatar('Анна'),
      avatar('Вера'),
    ]);
    await openList('Тип');
    expect(optionNames()).toEqual(['Epic', 'Story', 'Task', 'Bug']);
    await openList('Эпик');
    expect(optionNames()).toEqual(['Без эпика', 'TKT-1 Онбординг']);
    await openList('Метка');
    expect(optionNames()).toEqual(['backend', 'api']);
  });

  it('names an assignee from its content, so the initials do not contradict the name', () => {
    render(<Harness />);

    // An `aria-label` that does not contain the visible «ВЕ» breaks WCAG 2.5.3.
    expect(avatar('Вера')).not.toHaveAttribute('aria-label');
  });

  it('turns an avatar on and off', async () => {
    render(<Harness />);
    expect(avatar('Вера')).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(avatar('Вера'));
    await userEvent.click(avatar('Без исполнителя'));
    expect(latest.assigneeIds).toEqual(['vera', 'none']);
    expect(avatar('Вера')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(avatar('Вера'));
    expect(latest.assigneeIds).toEqual(['none']);
  });

  it('leaves only the avatar of the current user by «Только мои»', async () => {
    render(<Harness initial={{ ...emptyIssueFilter(), assigneeIds: ['vera'] }} />);
    expect(onlyMine()).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(onlyMine());
    expect(onlyMine()).toHaveAttribute('aria-pressed', 'true');
    expect(avatar('Анна')).toHaveAttribute('aria-pressed', 'true');
    expect(avatar('Вера')).toHaveAttribute('aria-pressed', 'false');
  });

  it('releases «Только мои» when another assignee is added', async () => {
    render(<Harness initial={{ ...emptyIssueFilter(), assigneeIds: ['anna'] }} />);
    await userEvent.click(avatar('Вера'));
    expect(latest.assigneeIds).toEqual(['anna', 'vera']);
    expect(onlyMine()).toHaveAttribute('aria-pressed', 'false');
  });

  it.each([
    ['a viewer', 'gleb'],
    ['an owner outside the project', 'olga'],
  ])('has no «Только мои» for %s and keeps the other filters', (_who, userId) => {
    render(<Harness userId={userId} />);
    expect(screen.queryByRole('button', { name: 'Только мои' })).not.toBeInTheDocument();
    expect(avatars()).toBeInTheDocument();
    for (const name of ['Тип', 'Эпик', 'Метка']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('resets every filter and then hides the reset button', async () => {
    render(<Harness />);
    expect(screen.queryByRole('button', { name: 'Сбросить фильтры' })).not.toBeInTheDocument();
    await userEvent.click(onlyMine());
    await userEvent.click(screen.getByRole('button', { name: 'Тип' }));
    await userEvent.click(screen.getByRole('option', { name: 'Bug' }));
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(latest).toEqual(emptyIssueFilter());
    expect(onlyMine()).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Тип' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сбросить фильтры' })).not.toBeInTheDocument();
  });
});
