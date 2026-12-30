import type { DemoProject } from './story-types.js';

/** The sprint with blockers: two issues are blocked, one more stands still, and the pace suffers. */
export const MOBILE: DemoProject = {
  key: 'MOB',
  name: 'Мобильное приложение',
  description: 'Заказы и уведомления в телефоне покупателя.',
  labels: ['iOS', 'Android', 'бэкенд'],
  epics: ['Заказы в приложении', 'Уведомления'],
  backlog: [
    { title: 'Вход по отпечатку пальца', points: 5 },
    { title: 'Сканер штрихкода товара', points: 8 },
    { title: 'Оценка доставки после получения', points: 3 },
    { title: 'Виджет статуса заказа', points: 5 },
  ],
  details: {
    'Вход по номеру телефона': { epic: 'Заказы в приложении', labels: ['iOS', 'Android'] },
    'Экран списка заказов': { epic: 'Заказы в приложении', labels: ['iOS', 'Android'] },
    'Push-уведомления о статусе заказа': {
      epic: 'Уведомления',
      labels: ['iOS', 'бэкенд'],
      description: [
        'Уведомление приходит, когда заказ собран, отправлен и готов к выдаче.',
        'Для iOS нужны ключи APNs из аккаунта заказчика.',
      ],
    },
    'Оплата по СБП из приложения': {
      epic: 'Заказы в приложении',
      labels: ['бэкенд'],
      description: ['Покупатель переходит в приложение банка и возвращается к заказу.'],
    },
    'Галерея фото в карточке товара': {
      epic: 'Заказы в приложении',
      labels: ['iOS', 'Android'],
      description: ['Листание фото и увеличение щипком.'],
    },
    'История заказов в профиле': { epic: 'Заказы в приложении', labels: ['бэкенд'] },
    'Вход по отпечатку пальца': { epic: 'Заказы в приложении', labels: ['iOS', 'Android'] },
  },
  sprints: [
    {
      name: 'MOB: заказы и уведомления',
      goal: 'Покупатель оформляет заказ в приложении и получает уведомления о его статусе',
      confidence: ['44444', '44443', '43434', '33324', '33324'],
      issues: [
        { title: 'Вход по номеру телефона', by: 'ilya', points: 5, start: 1, review: 2, done: 3 },
        { title: 'Экран списка заказов', by: 'mark', points: 5, start: 1, review: 3, done: 4 },
        { title: 'Иконка и экран запуска', by: 'anya', points: 2, start: 2, done: 2 },
        { title: 'Кэш каталога для работы без сети', by: 'oleg', points: 3, start: 3, done: 5 },
        {
          title: 'Push-уведомления о статусе заказа',
          by: 'ilya',
          points: 8,
          start: 2,
          blocked: {
            day: 4,
            reason: 'Нет ключей APNs: ждём доступ к аккаунту разработчика от заказчика.',
          },
          comments: [
            {
              day: 4,
              by: 'ilya',
              text: 'Заказчик пока не выдал доступ, без ключей проверить на айфоне нельзя.',
            },
            {
              day: 5,
              by: 'anya',
              text: 'напомни, пожалуйста, заказчику про доступ, мы стоим второй день.',
              mention: 'oleg',
            },
          ],
        },
        {
          title: 'Оплата по СБП из приложения',
          by: 'mark',
          points: 5,
          start: 2,
          blocked: { day: 3, reason: 'Банк до сих пор не выдал тестовый терминал для СБП.' },
        },
        {
          title: 'Галерея фото в карточке товара',
          by: 'anya',
          points: 3,
          start: 1,
          comments: [
            {
              day: 4,
              by: 'dmitry',
              text: 'Свайп между фото нужен в первую очередь, увеличение можно позже.',
            },
          ],
        },
        { title: 'История заказов в профиле', by: 'dmitry', points: 3, start: 5 },
        { title: 'Повтор прошлого заказа одной кнопкой', by: 'oleg', points: 3 },
        { title: 'Тёмная тема в настройках', by: 'anya', points: 3 },
      ],
    },
  ],
};
