import { IssuePriorities, IssueTypes } from './issue-enums.js';

/** The languages that the example project is written in. */
export enum ExampleLocales {
  Ru = 'ru',
  En = 'en',
}

/** An issue of the example. All of them are ready for a sprint. */
export interface ExampleIssue {
  type: IssueTypes;
  title: string;
  storyPoints: number;
  priority: IssuePriorities;
  /** Position of its epic in `epics`, starting at 1. */
  epicNumber: number;
  /** Plain text of one paragraph. */
  description: string;
  acceptanceCriteria: readonly string[];
}

/** The content of the example project in one language. */
export interface ExampleBacklog {
  name: string;
  key: string;
  description: string;
  /** Titles of the epics. They are created before the issues. */
  epics: readonly string[];
  issues: readonly ExampleIssue[];
}

interface LocalizedText {
  title: string;
  description: string;
  acceptanceCriteria: readonly string[];
}

type Texts = Record<ExampleLocales, LocalizedText>;

/** An issue in all languages: its numbers are written once, so the languages cannot differ. */
interface IssueTemplate {
  type: IssueTypes;
  storyPoints: number;
  priority: IssuePriorities;
  epicNumber: number;
  texts: Texts;
}

const { Story, Task, Bug } = IssueTypes;
const { High, Medium, Low } = IssuePriorities;

const PROJECT: Record<ExampleLocales, Pick<ExampleBacklog, 'name' | 'key' | 'description'>> = {
  ru: {
    name: 'Пример',
    key: 'PRM',
    description:
      'Сервис записи на занятия. Клиенты смотрят расписание, записываются на занятия и получают напоминания.',
  },
  en: {
    name: 'Example',
    key: 'EXM',
    description:
      'A class booking service. Clients see the schedule, book classes and get reminders.',
  },
};

const EPICS: readonly Record<ExampleLocales, string>[] = [
  { ru: 'Расписание занятий', en: 'Class schedule' },
  { ru: 'Запись на занятие', en: 'Class booking' },
  { ru: 'Напоминания', en: 'Reminders' },
];

const ISSUES: readonly IssueTemplate[] = [
  {
    type: Task,
    storyPoints: 3,
    priority: High,
    epicNumber: 1,
    texts: {
      ru: {
        title: 'Настроить базу данных занятий',
        description:
          'Создать таблицы занятий, тренеров и записей. На них будут опираться расписание и запись.',
        acceptanceCriteria: [
          'Для занятия хранятся название, тренер, время начала и число мест',
          'Миграция применяется к пустой базе без ошибок',
          'Есть тестовые занятия для разработки',
        ],
      },
      en: {
        title: 'Set up the class database',
        description:
          'Create the tables for classes, trainers and bookings. The schedule and booking will rely on them.',
        acceptanceCriteria: [
          'A class stores its name, trainer, start time and number of places',
          'The migration runs on an empty database without errors',
          'There are sample classes for development',
        ],
      },
    },
  },
  {
    type: Story,
    storyPoints: 5,
    priority: High,
    epicNumber: 1,
    texts: {
      ru: {
        title: 'Показать расписание на неделю',
        description:
          'Клиент видит занятия текущей недели по дням. Так он выбирает, на какое занятие прийти.',
        acceptanceCriteria: [
          'Занятия сгруппированы по дням и отсортированы по времени начала',
          'У каждого занятия показаны тренер и число свободных мест',
          'Можно перейти на следующую неделю',
        ],
      },
      en: {
        title: 'Show the weekly schedule',
        description:
          'A client sees the classes of the current week day by day. This is how they choose which class to attend.',
        acceptanceCriteria: [
          'Classes are grouped by day and sorted by start time',
          'Each class shows its trainer and the number of free places',
          'The client can go to the next week',
        ],
      },
    },
  },
  {
    type: Story,
    storyPoints: 5,
    priority: High,
    epicNumber: 2,
    texts: {
      ru: {
        title: 'Записаться на занятие',
        description: 'Клиент бронирует место на выбранном занятии прямо из расписания.',
        acceptanceCriteria: [
          'После записи число свободных мест уменьшается на одно',
          'Нельзя записаться на одно занятие дважды',
          'Нельзя записаться на занятие, которое уже началось',
        ],
      },
      en: {
        title: 'Book a class',
        description: 'A client reserves a place in the chosen class right from the schedule.',
        acceptanceCriteria: [
          'After booking, the number of free places goes down by one',
          'A client cannot book the same class twice',
          'A client cannot book a class that has already started',
        ],
      },
    },
  },
  {
    type: Story,
    storyPoints: 3,
    priority: High,
    epicNumber: 2,
    texts: {
      ru: {
        title: 'Отменить запись',
        description: 'Клиент отменяет запись, если не сможет прийти. Место достаётся другим.',
        acceptanceCriteria: [
          'После отмены место снова становится свободным',
          'Отменённая запись пропадает из списка записей клиента',
        ],
      },
      en: {
        title: 'Cancel a booking',
        description: 'A client cancels a booking when they cannot come. Others can take the place.',
        acceptanceCriteria: [
          'After cancelling, the place is free again',
          'The cancelled booking leaves the list of the client bookings',
        ],
      },
    },
  },
  {
    type: Bug,
    storyPoints: 2,
    priority: High,
    epicNumber: 1,
    texts: {
      ru: {
        title: 'Время занятия показано в чужом часовом поясе',
        description:
          'Расписание показывает время в поясе сервера, а не студии. Из-за этого клиенты приходят не вовремя.',
        acceptanceCriteria: [
          'Время занятия показано в часовом поясе студии',
          'Переход на летнее время не сдвигает занятия',
        ],
      },
      en: {
        title: 'Class time is shown in a wrong time zone',
        description:
          'The schedule shows the time in the zone of the server, not of the studio. Because of this, clients come at the wrong time.',
        acceptanceCriteria: [
          'Class time is shown in the time zone of the studio',
          'The change to summer time does not move classes',
        ],
      },
    },
  },
  {
    type: Story,
    storyPoints: 3,
    priority: Medium,
    epicNumber: 2,
    texts: {
      ru: {
        title: 'Закрыть запись, когда мест нет',
        description: 'На заполненное занятие записаться нельзя, и клиент видит это заранее.',
        acceptanceCriteria: [
          'У занятия без свободных мест кнопка записи недоступна',
          'Два клиента не могут занять одно последнее место',
        ],
      },
      en: {
        title: 'Close booking when a class is full',
        description: 'Nobody can book a full class, and the client sees this in advance.',
        acceptanceCriteria: [
          'The booking button of a class without free places is disabled',
          'Two clients cannot take the same last place',
        ],
      },
    },
  },
  {
    type: Story,
    storyPoints: 3,
    priority: Medium,
    epicNumber: 1,
    texts: {
      ru: {
        title: 'Отфильтровать расписание по тренеру',
        description: 'Клиент видит только занятия выбранного тренера.',
        acceptanceCriteria: [
          'В расписании остаются только занятия выбранного тренера',
          'Фильтр можно сбросить одним действием',
        ],
      },
      en: {
        title: 'Filter the schedule by trainer',
        description: 'A client sees only the classes of the chosen trainer.',
        acceptanceCriteria: [
          'Only the classes of the chosen trainer stay in the schedule',
          'The filter can be cleared in one action',
        ],
      },
    },
  },
  {
    type: Story,
    storyPoints: 3,
    priority: Medium,
    epicNumber: 3,
    texts: {
      ru: {
        title: 'Отправить письмо с подтверждением записи',
        description: 'После записи клиент получает письмо с деталями занятия.',
        acceptanceCriteria: [
          'В письме указаны название занятия, тренер, дата и время',
          'В письме есть ссылка для отмены записи',
          'Ошибка отправки не отменяет запись',
        ],
      },
      en: {
        title: 'Send a booking confirmation email',
        description: 'After booking, the client gets an email with the details of the class.',
        acceptanceCriteria: [
          'The email names the class, the trainer, the date and the time',
          'The email has a link to cancel the booking',
          'A failed delivery does not cancel the booking',
        ],
      },
    },
  },
  {
    type: Story,
    storyPoints: 5,
    priority: Medium,
    epicNumber: 3,
    texts: {
      ru: {
        title: 'Напомнить о занятии за день',
        description: 'За сутки до занятия клиент получает напоминание, чтобы не забыть о нём.',
        acceptanceCriteria: [
          'Напоминание приходит за 24 часа до начала занятия',
          'После отмены записи напоминание не приходит',
          'Напоминание отправляется только один раз',
        ],
      },
      en: {
        title: 'Remind about a class one day before',
        description: 'A day before the class, the client gets a reminder so as not to forget it.',
        acceptanceCriteria: [
          'The reminder arrives 24 hours before the class starts',
          'No reminder arrives after the booking is cancelled',
          'The reminder is sent only once',
        ],
      },
    },
  },
  {
    type: Story,
    storyPoints: 8,
    priority: Medium,
    epicNumber: 2,
    texts: {
      ru: {
        title: 'Вести лист ожидания',
        description:
          'Клиент встаёт в очередь на заполненное занятие. Когда место освобождается, он его получает.',
        acceptanceCriteria: [
          'Встать в очередь можно, только когда мест нет',
          'Освободившееся место получает первый в очереди',
          'Клиент получает письмо, когда переходит из очереди в записанные',
          'Клиент может выйти из очереди',
        ],
      },
      en: {
        title: 'Keep a waiting list',
        description:
          'A client joins the queue for a full class. When a place becomes free, they get it.',
        acceptanceCriteria: [
          'A client can join the queue only when the class is full',
          'The first client in the queue gets the free place',
          'The client gets an email when they move from the queue to the booked list',
          'A client can leave the queue',
        ],
      },
    },
  },
  {
    type: Task,
    storyPoints: 1,
    priority: Low,
    epicNumber: 2,
    texts: {
      ru: {
        title: 'Описать правила отмены записи',
        description: 'Записать, до какого времени можно отменить запись, и показать это клиентам.',
        acceptanceCriteria: [
          'В правилах указан крайний срок отмены',
          'Ссылка на правила есть на странице записи',
        ],
      },
      en: {
        title: 'Describe the cancellation rules',
        description:
          'Write down until what time a booking can be cancelled, and show it to clients.',
        acceptanceCriteria: [
          'The rules name the deadline for cancelling',
          'The booking page links to the rules',
        ],
      },
    },
  },
  {
    type: Story,
    storyPoints: 5,
    priority: Low,
    epicNumber: 3,
    texts: {
      ru: {
        title: 'Собрать отзывы о занятии',
        description:
          'После занятия клиент получает просьбу оценить его. Отзывы помогают улучшать расписание.',
        acceptanceCriteria: [
          'Просьба об отзыве приходит после окончания занятия',
          'Клиент ставит оценку от 1 до 5 и может добавить комментарий',
          'Оставить отзыв могут только те, кто был записан',
        ],
      },
      en: {
        title: 'Collect feedback about a class',
        description:
          'After the class, the client is asked to rate it. The feedback helps to improve the schedule.',
        acceptanceCriteria: [
          'The request for feedback arrives after the class ends',
          'The client gives a rating from 1 to 5 and can add a comment',
          'Only clients who booked the class can leave feedback',
        ],
      },
    },
  },
];

/** @returns the content of the example project in the language */
export function exampleBacklog(locale: ExampleLocales): ExampleBacklog {
  return {
    ...PROJECT[locale],
    epics: EPICS.map((epic) => epic[locale]),
    issues: ISSUES.map(({ texts, ...issue }) => ({ ...issue, ...texts[locale] })),
  };
}
