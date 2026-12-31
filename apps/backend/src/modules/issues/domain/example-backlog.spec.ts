import { describe, expect, it } from 'vitest';
import { isReadyForSprint } from './definition-of-ready.js';
import { ExampleLocales, exampleBacklog } from './example-backlog.js';
import { IssuePriorities, IssueTypes } from './issue-enums.js';

const { Story, Task, Bug } = IssueTypes;
const { High, Medium, Low } = IssuePriorities;

/** Type, points, priority and epic number of the twelve issues, the same in both languages. */
const SHAPE = [
  [Task, 3, High, 1],
  [Story, 5, High, 1],
  [Story, 5, High, 2],
  [Story, 3, High, 2],
  [Bug, 2, High, 1],
  [Story, 3, Medium, 2],
  [Story, 3, Medium, 1],
  [Story, 3, Medium, 3],
  [Story, 5, Medium, 3],
  [Story, 8, Medium, 2],
  [Task, 1, Low, 2],
  [Story, 5, Low, 3],
];

const TEXTS = {
  [ExampleLocales.Ru]: {
    name: 'Пример',
    key: 'PRM',
    epics: ['Расписание занятий', 'Запись на занятие', 'Напоминания'],
    titles: [
      'Настроить базу данных занятий',
      'Показать расписание на неделю',
      'Записаться на занятие',
      'Отменить запись',
      'Время занятия показано в чужом часовом поясе',
      'Закрыть запись, когда мест нет',
      'Отфильтровать расписание по тренеру',
      'Отправить письмо с подтверждением записи',
      'Напомнить о занятии за день',
      'Вести лист ожидания',
      'Описать правила отмены записи',
      'Собрать отзывы о занятии',
    ],
  },
  [ExampleLocales.En]: {
    name: 'Example',
    key: 'EXM',
    epics: ['Class schedule', 'Class booking', 'Reminders'],
    titles: [
      'Set up the class database',
      'Show the weekly schedule',
      'Book a class',
      'Cancel a booking',
      'Class time is shown in a wrong time zone',
      'Close booking when a class is full',
      'Filter the schedule by trainer',
      'Send a booking confirmation email',
      'Remind about a class one day before',
      'Keep a waiting list',
      'Describe the cancellation rules',
      'Collect feedback about a class',
    ],
  },
};

describe('example backlog', () => {
  describe.each(Object.values(ExampleLocales))('in %s', (locale) => {
    const example = exampleBacklog(locale);

    it('names the project, its key, the three epics and the twelve issues', () => {
      expect(example.name).toBe(TEXTS[locale].name);
      expect(example.key).toBe(TEXTS[locale].key);
      expect(example.epics).toEqual(TEXTS[locale].epics);
      expect(example.issues.map((issue) => issue.title)).toEqual(TEXTS[locale].titles);
    });

    it('gives each issue the type, the estimate, the priority and the epic of the table', () => {
      expect(
        example.issues.map((issue) => [
          issue.type,
          issue.storyPoints,
          issue.priority,
          issue.epicNumber,
        ]),
      ).toEqual(SHAPE);
    });

    it('has only issues that are ready for a sprint', () => {
      const ready = example.issues.map((issue) =>
        isReadyForSprint({
          type: issue.type,
          storyPoints: issue.storyPoints,
          hasDescription: issue.description.trim().length > 0,
          acceptanceCriteriaCount: issue.acceptanceCriteria.length,
        }),
      );
      expect(ready).toEqual(Array(12).fill(true));
    });

    it('gives each issue two to four criteria', () => {
      const outside = example.issues.filter(
        (issue) => issue.acceptanceCriteria.length < 2 || issue.acceptanceCriteria.length > 4,
      );
      expect(outside).toEqual([]);
    });
  });

  it('has the same number of criteria for the same issue in both languages', () => {
    const counts = (locale: ExampleLocales) =>
      exampleBacklog(locale).issues.map((issue) => issue.acceptanceCriteria.length);
    expect(counts(ExampleLocales.En)).toEqual(counts(ExampleLocales.Ru));
  });

  it('writes the English texts without Cyrillic letters', () => {
    expect(JSON.stringify(exampleBacklog(ExampleLocales.En))).not.toMatch(/\p{Script=Cyrillic}/u);
  });
});
