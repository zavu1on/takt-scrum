import type { Notification, NotificationsResponse } from '@takt/contracts';
import { http, HttpResponse } from 'msw';

type NotificationOfType<T extends Notification['type']> = Extract<Notification, { type: T }>;
type IssueNotificationType = Exclude<Notification['type'], 'sprint_arrhythmia'>;
type Overrides = Partial<
  Omit<NotificationOfType<'issue_status_changed'>, 'type'> & { type: IssueNotificationType }
>;

let counter = 0;

/** The fields of every kind of an unread notification. */
function makeBase() {
  counter += 1;
  return {
    id: `0193a1b2-7c1f-7e0a-8a52-${String(counter).padStart(12, '0')}`,
    createdAt: '2027-01-11T09:00:00.000Z',
    readAt: null,
  };
}

/** An unread notification about `TKT-1`. Later calls make newer ids, as UUID v7 does. */
export function makeNotification(overrides: Overrides = {}): Notification {
  const { type = 'issue_assigned', from, to, ...rest } = overrides;
  const base = {
    ...makeBase(),
    actor: {
      userId: '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a11',
      name: 'Анна',
      avatarUrl: null,
    },
    issue: { key: 'TKT-1', projectKey: 'TKT', title: 'Настроить CI' },
    ...rest,
  };
  return type === 'issue_status_changed'
    ? { ...base, type, from: from ?? 'todo', to: to ?? 'review' }
    : { ...base, type };
}

/** An unread notification: the Pulse of «Спринт 1» of `TKT` fell to 35. */
export function makeArrhythmiaNotification(
  overrides: Partial<Omit<NotificationOfType<'sprint_arrhythmia'>, 'type'>> = {},
): Notification {
  return {
    ...makeBase(),
    type: 'sprint_arrhythmia',
    sprint: { projectKey: 'TKT', number: 1, name: 'Спринт 1' },
    score: 35,
    ...overrides,
  };
}

/** Answers `GET .../notifications` with the list. `unreadCount` defaults to the unread ones in it. */
export const notificationsAre = (
  notifications: Notification[],
  unreadCount = notifications.filter((item) => item.readAt === null).length,
) =>
  http.get('*/api/organizations/:orgId/notifications', () =>
    HttpResponse.json({ notifications, unreadCount } satisfies NotificationsResponse),
  );

const serverError = () =>
  HttpResponse.json(
    { statusCode: 500, error: 'Internal Server Error', message: 'Boom' },
    { status: 500 },
  );

/**
 * A server that keeps the notifications and applies the read marks to them. `marked` and `through`
 * record the requests. `hold(id)` keeps the answer to one mark until the returned function is called,
 * and `fail(id)` makes it an error.
 */
export function notificationServer(initial: Notification[]) {
  let list = initial;
  const marked: string[] = [];
  const through: string[] = [];
  const failing = new Set<string>();
  const held = new Map<string, Promise<void>>();
  const readWhere = (matches: (item: Notification) => boolean) => {
    list = list.map((item) =>
      matches(item) && item.readAt === null
        ? { ...item, readAt: '2027-01-11T10:00:00.000Z' }
        : item,
    );
  };
  const handlers = [
    http.get('*/api/organizations/:orgId/notifications', () =>
      HttpResponse.json({
        notifications: list,
        unreadCount: list.filter((item) => item.readAt === null).length,
      } satisfies NotificationsResponse),
    ),
    http.put('*/api/organizations/:orgId/notifications/:id/read', async ({ params }) => {
      const id = String(params.id);
      marked.push(id);
      await held.get(id);
      if (failing.has(id)) return serverError();
      readWhere((item) => item.id === id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post('*/api/organizations/:orgId/notifications/read-all', async ({ request }) => {
      const body = (await request.json()) as { through: string };
      through.push(body.through);
      await held.get('all');
      if (failing.has('all')) return serverError();
      readWhere((item) => item.id <= body.through);
      return new HttpResponse(null, { status: 204 });
    }),
  ];

  return {
    handlers,
    marked,
    through,
    fail: (id: string) => void failing.add(id),
    hold: (id: string) => {
      let release = () => {};
      held.set(id, new Promise<void>((resolve) => (release = resolve)));
      return release;
    },
  };
}
