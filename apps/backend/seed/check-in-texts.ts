import type { DemoSprintIssue } from './stories/story-types.js';

const PROGRESS = [
  'основной сценарий уже работает',
  'разобраны замечания с ревью',
  'добавлена обработка ошибок',
  'уточнены детали по макетам',
  'закрыты краевые случаи',
];

const HELP_DONE = [
  'Ревью кода коллег и мелкие правки.',
  'Уточнение требований по задачам из бэклога.',
  'Проверка свежей сборки на тестовом стенде.',
  'Помощь команде с тестированием.',
];

const HELP_PLAN = [
  'Посмотреть открытые ревью.',
  'Подготовить задачи к следующему планированию.',
  'Прогнать основные сценарии перед демо.',
  'Помочь с задачами, которые ближе к готовности.',
];

// An issue without points came over from the previous sprint, so its work has begun before.
const startOf = (issue: DemoSprintIssue) =>
  issue.start ?? (issue.points === undefined ? 0 : undefined);

const startedBy = (issue: DemoSprintIssue, day: number) => (startOf(issue) ?? Infinity) <= day;

const openOn = (issue: DemoSprintIssue, day: number) =>
  issue.done === undefined || issue.done >= day;

export interface CheckInTexts {
  doneText: string;
  planText: string;
  blockersText: string | null;
}

/**
 * The answers of a check-in, made from the issues of the author, so they agree with the board.
 * @param own the issues of the author in the sprint
 * @param day the working day of the sprint, from 1
 * @param variant picks among the wordings, so that neighbours do not repeat each other
 */
export function checkInTexts(
  own: readonly DemoSprintIssue[],
  day: number,
  variant: number,
): CheckInTexts {
  const pick = (texts: readonly string[]) => texts[variant % texts.length]!;

  const finished = own.find((issue) => issue.done === day - 1);
  const yesterday = own.find((issue) => startedBy(issue, day - 1) && openOn(issue, day));
  const current = own.find((issue) => startedBy(issue, day) && openOn(issue, day));
  const next = own.find((issue) => issue.start !== undefined && issue.start > day);
  const stuck = own.find(
    ({ blocked }) => blocked !== undefined && blocked.day <= day && day <= (blocked.until ?? day),
  );

  let doneText = pick(HELP_DONE);
  if (finished !== undefined) doneText = `Задача «${finished.title}» готова и закрыта.`;
  else if (yesterday !== undefined) doneText = `«${yesterday.title}»: ${pick(PROGRESS)}.`;

  let planText = pick(HELP_PLAN);
  if (current !== undefined) {
    planText = pick([
      `Продолжаю «${current.title}».`,
      `Довожу «${current.title}» до ревью.`,
      `Проверяю «${current.title}» и дописываю тесты.`,
    ]);
  } else if (next !== undefined) planText = `Берусь за «${next.title}».`;

  return { doneText, planText, blockersText: stuck?.blocked?.reason ?? null };
}
