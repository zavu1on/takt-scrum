import type { INestApplication } from '@nestjs/common';
import type {
  NotificationsResponse,
  RetroResponse,
  SprintBurndownResponse,
  SprintHistoryResponse,
  SprintPulseResponse,
  SprintReplayResponse,
  VelocityReportResponse,
} from '@takt/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JobScheduler } from '../src/jobs/job-scheduler.js';
import { ManualJobScheduler } from '../src/jobs/testing/manual-job-scheduler.js';
import { MailQueue } from '../src/mail/application/ports/mail-queue.js';
import { MailLocales, VerifyEmailMessage } from '../src/mail/domain/mail-message.js';
import { PulseRecalculationQueue } from '../src/modules/pulse/application/ports/pulse-recalculation-queue.js';
import { CalendarDate } from '../src/shared/domain/calendar-date.js';
import { ObjectStorage } from '../src/storage/application/ports/object-storage.js';
import { InMemoryObjectStorage } from '../src/storage/testing/in-memory-object-storage.js';
import { createTestApp } from '../test/create-test-app.js';
import { ORIGIN, setCookies, signUpBody, uniqueEmail } from '../test/auth-helpers.js';
import { organizationTestKit, uniqueSlug } from '../test/organization-test-helpers.js';
import { ProjectKeyTakenError } from '../src/modules/projects/domain/projects.errors.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { newId } from '../src/shared/domain/id.js';
import { createSeedContext } from './create-seed-context.js';
import { DemoConflictError } from './demo-conflict.error.js';
import { DEMO_ORGANIZATION, DEMO_USERS } from './demo-identity.js';
import { loadDemo } from './load-demo.js';
import type { DemoStory } from './stories/demo-story.js';

/** Enough to check what a repeated run keeps and replaces, without the history of the demo. */
const SHORT_STORY: DemoStory = {
  projects: [
    { key: 'SHOP', name: 'Shop', description: null },
    { key: 'MOB', name: 'Mobile', description: null },
    { key: 'WEB', name: 'Web', description: null },
  ],
};

const OLEG = 'oleg@demo.takt.local';
const PASSWORD = 'takt-demo';

/** One role in each of the three projects. */
const thrice = (role: string) => [role, role, role];

describe('loadDemo', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const rename = (from: string, to: string) =>
    prisma.user.update({ where: { email: from }, data: { email: to } });

  beforeAll(async () => {
    // The Pulse of a demo loaded for another day is read as of that day.
    app = await createTestApp({ e2eClock: true });
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  const load = (story: DemoStory = SHORT_STORY) => loadDemo(app, new Date(), story);

  const signIn = async (email: string, password = PASSWORD) => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/sign-in/email')
      .set('Origin', ORIGIN)
      .send({ email, password })
      .expect(200);
    return setCookies(res);
  };

  const send = (method: 'get' | 'post', url: string, cookie: string[]) =>
    request(app.getHttpServer())[method](url).set('Origin', ORIGIN).set('Cookie', cookie);

  const projectKeys = async () => {
    const projects = await prisma.project.findMany({
      where: { organizationId: DEMO_ORGANIZATION.id },
      orderBy: { key: 'asc' },
    });
    return projects.map((project) => project.key);
  };

  /** Organization and project roles of the members, as they are stored. */
  const team = async () => {
    const memberships = await prisma.membership.findMany({
      where: { organizationId: DEMO_ORGANIZATION.id, status: 'active' },
      include: { projectMembers: true },
    });
    const users = await prisma.user.findMany({
      where: { id: { in: memberships.map((membership) => membership.userId) } },
    });
    return memberships
      .map((membership) => {
        const user = users.find((candidate) => candidate.id === membership.userId)!;
        const projectRoles = membership.projectMembers.map(
          (member) => `${member.role}/${member.scrumRole}`,
        );
        return [user.email, user.name, user.emailVerified, membership.role, projectRoles];
      })
      .toSorted((a, b) => String(a[0]).localeCompare(String(b[0])));
  };

  /**
   * Everything a run may touch, and the rows of the given outsiders. Other test files write to the
   * same database, so the whole tables cannot be compared.
   */
  const stored = async (outsiderEmails: string[] = []) => {
    const users = await prisma.user.findMany({
      where: {
        OR: [{ id: { in: DEMO_USERS.map((user) => user.id) } }, { email: { in: outsiderEmails } }],
      },
      include: { accounts: true, sessions: { orderBy: { id: 'asc' } } },
      orderBy: { id: 'asc' },
    });
    const organizations = await prisma.organization.findMany({
      where: { OR: [{ id: DEMO_ORGANIZATION.id }, { slug: DEMO_ORGANIZATION.slug }] },
      include: { memberships: { orderBy: { id: 'asc' } }, projects: { orderBy: { id: 'asc' } } },
      orderBy: { id: 'asc' },
    });
    return { users, organizations };
  };

  /** Removes the demo organization, so that another one can take its address. */
  const dropDemoOrganization = async () => {
    await prisma.project.deleteMany({ where: { organizationId: DEMO_ORGANIZATION.id } });
    await prisma.organization.deleteMany({ where: { id: DEMO_ORGANIZATION.id } });
  };

  const DEMO_TEAM = [
    ['anya@demo.takt.local', 'Аня Лебедева', true, 'admin', thrice('member/scrum_master')],
    ['dmitry@demo.takt.local', 'Дмитрий Орлов', true, 'member', thrice('member/product_owner')],
    ['ilya@demo.takt.local', 'Илья Соколов', true, 'member', thrice('member/developer')],
    ['mark@demo.takt.local', 'Марк Зимин', true, 'member', thrice('member/developer')],
    [OLEG, 'Олег Громов', true, 'owner', thrice('lead/null')],
  ];

  it('creates the demo organization with five members and three projects', async () => {
    await load();

    const organization = await prisma.organization.findUniqueOrThrow({
      where: { slug: 'takt-demo' },
    });
    expect(organization).toMatchObject({
      id: DEMO_ORGANIZATION.id,
      name: 'Takt Demo',
      timezone: 'Europe/Moscow',
      // Monday to Friday as bits.
      workingDays: 0b0011111,
    });
    expect(await projectKeys()).toEqual(['MOB', 'SHOP', 'WEB']);
    expect(await team()).toEqual(DEMO_TEAM);
    await send('get', '/api/me', await signIn(OLEG)).expect(200);
  });

  it('replaces everything a reader changed in the demo organization', async () => {
    await load();
    const cookie = await signIn(OLEG);
    const organizationUrl = `/api/organizations/${DEMO_ORGANIZATION.id}`;
    await send('post', `${organizationUrl}/projects/SHOP/issues`, cookie)
      .send({ type: 'task', title: 'Issue of a reader' })
      .expect(201);
    await send('post', `${organizationUrl}/projects`, cookie)
      .send({ name: 'New', key: 'NEW' })
      .expect(201);
    await send('post', '/api/auth/change-password', cookie)
      .send({ currentPassword: PASSWORD, newPassword: 'another-password-1' })
      .expect(200);
    await prisma.user.update({
      where: { email: OLEG },
      data: {
        name: 'Someone',
        email: 'renamed@example.com',
        emailVerified: false,
        locale: 'en',
        theme: 'dark',
        timezone: 'UTC',
        deletedAt: new Date(),
      },
    });

    await load();

    expect(await prisma.issue.count({ where: { organizationId: DEMO_ORGANIZATION.id } })).toBe(0);
    expect(await projectKeys()).toEqual(['MOB', 'SHOP', 'WEB']);
    expect(await team()).toEqual(DEMO_TEAM);
    expect(await prisma.user.findUniqueOrThrow({ where: { email: OLEG } })).toMatchObject({
      locale: 'ru',
      theme: 'system',
      timezone: 'Europe/Moscow',
      deletedAt: null,
    });
    await signIn(OLEG);
  });

  it('keeps the open session of a demo user', async () => {
    await load();
    const cookie = await signIn(OLEG);

    await load();

    const me = await send('get', '/api/me', cookie).expect(200);
    expect(me.body).toMatchObject({ email: OLEG, name: 'Олег Громов' });
  });

  it('completes the demo after an interrupted run', async () => {
    const [shop, mobile] = SHORT_STORY.projects;
    // The second project takes a key twice, so the run stops with a half filled organization.
    await expect(load({ projects: [shop!, mobile!, mobile!] })).rejects.toThrow(
      ProjectKeyTakenError,
    );
    expect(await projectKeys()).toEqual(['MOB', 'SHOP']);

    await load();

    expect(await projectKeys()).toEqual(['MOB', 'SHOP', 'WEB']);
    expect(await team()).toEqual(DEMO_TEAM);
  });

  it('changes nothing when another organization has the address', async () => {
    await load();
    await prisma.user.update({ where: { email: OLEG }, data: { name: 'Renamed' } });
    await dropDemoOrganization();
    const foreign = await prisma.organization.create({
      data: {
        id: newId(),
        name: 'Not ours',
        slug: 'takt-demo',
        timezone: 'UTC',
        workingDays: 31,
      },
    });
    try {
      const before = await stored();

      const failure = load();

      await expect(failure).rejects.toThrow(DemoConflictError);
      await expect(failure).rejects.toThrow('"takt-demo"');
      expect(await stored()).toEqual(before);
    } finally {
      await prisma.organization.delete({ where: { id: foreign.id } });
    }
  });

  it('changes nothing when a foreign account has the email of a demo user', async () => {
    await load();
    const email = 'anya@demo.takt.local';
    await prisma.user.update({ where: { email }, data: { email: 'anya.moved@example.com' } });
    await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(signUpBody({ email }))
      .expect(200);
    try {
      const before = await stored([email]);

      const failure = load();

      await expect(failure).rejects.toThrow(DemoConflictError);
      await expect(failure).rejects.toThrow(email);
      expect(await stored([email])).toEqual(before);
      expect(await projectKeys()).toEqual(['MOB', 'SHOP', 'WEB']);
    } finally {
      await prisma.user.deleteMany({
        where: { email, id: { notIn: DEMO_USERS.map((user) => user.id) } },
      });
    }
  });

  it('takes back the emails that demo users exchanged with each other', async () => {
    await load();
    const anya = 'anya@demo.takt.local';
    const mark = 'mark@demo.takt.local';
    await rename(anya, 'spare@demo.takt.local');
    await rename(mark, anya);
    await rename('spare@demo.takt.local', mark);

    await load();

    expect(await team()).toEqual(DEMO_TEAM);
  });

  it('keeps the accounts and organizations outside the demo', async () => {
    await load();
    const veraEmail = uniqueEmail('vera');
    const signUp = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(signUpBody({ name: 'Vera', email: veraEmail }))
      .expect(200);
    const acme = await send('post', '/api/organizations', setCookies(signUp))
      .send({ name: 'Acme', slug: uniqueSlug() })
      .expect(201);
    const own = await send('post', '/api/organizations', await signIn(OLEG))
      .send({ name: 'Личное', slug: uniqueSlug() })
      .expect(201);
    const vera = await prisma.user.findUniqueOrThrow({ where: { email: veraEmail } });
    await prisma.membership.create({
      data: {
        id: newId(),
        organizationId: DEMO_ORGANIZATION.id,
        userId: vera.id,
        role: 'member',
        joinedAt: new Date(),
      },
    });
    const outside = async () => ({
      vera: await prisma.user.findUniqueOrThrow({
        where: { id: vera.id },
        include: { accounts: true, sessions: true },
      }),
      organizations: await prisma.organization.findMany({
        where: { id: { in: [acme.body.id, own.body.id] } },
        include: { memberships: { orderBy: { id: 'asc' } } },
        orderBy: { id: 'asc' },
      }),
    });
    const before = await outside();

    await load();

    expect(await outside()).toEqual(before);
    expect(before.organizations).toHaveLength(2);
    expect(
      await prisma.membership.count({
        where: { organizationId: DEMO_ORGANIZATION.id, userId: vera.id },
      }),
    ).toBe(0);
  });

  it('opens the demo after sign-in, also when the reader visited an own organization', async () => {
    await load();
    const cookie = await signIn(OLEG);
    const own = await send('post', '/api/organizations', cookie)
      .send({ name: 'Личное', slug: uniqueSlug() })
      .expect(201);
    await request(app.getHttpServer())
      .put(`/api/organizations/${own.body.id}/visit`)
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .expect(204);

    await load();

    // The app opens the first organization of the list after sign-in.
    const mine = await send('get', '/api/organizations', await signIn(OLEG)).expect(200);
    expect(mine.body[0]).toMatchObject({ slug: 'takt-demo' });
    const memberships = await prisma.membership.findMany({
      where: { organizationId: DEMO_ORGANIZATION.id },
    });
    expect(memberships).toHaveLength(5);
    expect(memberships.filter((membership) => membership.lastVisitedAt === null)).toEqual([]);
  });
});

/** A moment of a run, in the time of the demo organization. */
const msk = (moment: string) => new Date(`${moment}+03:00`);
const mskDay = (moment: Date) => CalendarDate.todayIn('Europe/Moscow', moment).toString();

/** The day of the latest of the moments. */
const latest = (moments: (Date | null)[]) =>
  mskDay(new Date(Math.max(...moments.flatMap((at) => (at === null ? [] : [at.getTime()])))));
/** A `date` column has no time of its own. */
const column = (date: Date) => date.toISOString().slice(0, 10);

// Loading the whole history several times takes much longer than a usual test.
describe('the demo story', { timeout: 120_000 }, () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let cookie: string[];
  let acme: { organizationId: string; before: unknown };
  let loadsAfterAcme = 0;

  const demoUrl = `/api/organizations/${DEMO_ORGANIZATION.id}`;

  /** The Pulse of the active sprint of a demo project as a reader sees it at the moment. */
  const pulseOf = async (key: string, at: Date) => {
    const sprint = await prisma.sprint.findFirstOrThrow({
      where: { status: 'active', project: { organizationId: DEMO_ORGANIZATION.id, key } },
    });
    const res = await request(app.getHttpServer())
      .get(`${demoUrl}/projects/${key}/sprints/${sprint.id}/pulse`)
      .set('Cookie', cookie)
      .set('X-Takt-Now', at.toISOString())
      .expect(200);
    return res.body as SprintPulseResponse;
  };

  /** Loads the whole story as if the command ran at the moment, and signs the reader in once. */
  const loadAt = async (now: Date) => {
    await loadDemo(app, now);
    loadsAfterAcme += 1;
    if (cookie === undefined) {
      const res = await request(app.getHttpServer())
        .post('/api/auth/sign-in/email')
        .set('Origin', ORIGIN)
        .send({ email: OLEG, password: PASSWORD })
        .expect(200);
      cookie = setCookies(res);
    }
  };

  /** The latest day of everything that the history dates by itself. */
  const lastDays = async () => {
    const where = { organizationId: DEMO_ORGANIZATION.id };
    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: DEMO_ORGANIZATION.id },
      include: { memberships: true, projects: { include: { members: true } } },
    });
    const sprints = await prisma.sprint.findMany({ where });
    return {
      organization: latest([
        organization.createdAt,
        ...organization.memberships.map((membership) => membership.joinedAt),
        ...organization.projects.flatMap((project) => [
          project.createdAt,
          ...project.members.map((member) => member.createdAt),
        ]),
      ]),
      sprints: latest(sprints.flatMap((sprint) => [sprint.startedAt, sprint.completedAt])),
      comments: latest(
        (await prisma.comment.findMany({ where })).map((comment) => comment.createdAt),
      ),
      activity: latest(
        (await prisma.activityEvent.findMany({ where })).map((event) => event.createdAt),
      ),
      notifications: latest(
        (await prisma.notification.findMany({ where })).map((row) => row.createdAt),
      ),
      checkIn: (await prisma.checkIn.findMany({ where }))
        .map((checkIn) => column(checkIn.date))
        .toSorted()
        .at(-1),
      snapshot: (await prisma.pulseSnapshot.findMany({ where }))
        .map((snapshot) => column(snapshot.date))
        .toSorted()
        .at(-1),
    };
  };

  /** Everything of an organization that a load could touch by mistake. */
  const storedPulseOf = async (organizationId: string) => ({
    sprints: await prisma.sprint.findMany({ where: { organizationId }, orderBy: { id: 'asc' } }),
    pulses: await prisma.sprintPulse.findMany({
      where: { organizationId },
      orderBy: { sprintId: 'asc' },
    }),
    snapshots: await prisma.pulseSnapshot.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
    notifications: await prisma.notification.findMany({
      where: { organizationId },
      orderBy: { id: 'asc' },
    }),
  });

  /** An organization of someone else with an active sprint, a saved Pulse and a notification. */
  const createAcme = async () => {
    const kit = organizationTestKit(app);
    const owner = await kit.signUp({ email: uniqueEmail('acme-owner') });
    const member = await kit.signUp({ email: uniqueEmail('acme-member') });
    await kit.verifyEmail(member.email);
    const organization = await kit.createOrganization(owner.cookie);
    await kit.addMember(organization.id, member.email, 'member');
    const projectUrl = `/api/organizations/${organization.id}/projects`;
    const post = (url: string, body: object) =>
      kit.send('post', url, owner.cookie).send(body).expect(201);
    await post(projectUrl, { name: 'Acme', key: 'ACM' });
    await post(`${projectUrl}/ACM/members`, {
      membershipId: await kit.membershipIdOf(organization.id, member.email),
      role: 'member',
    });
    const issue = await post(`${projectUrl}/ACM/issues`, {
      type: 'task',
      title: 'Foreign',
      storyPoints: 5,
    });
    const period = { startDate: '2027-01-04', endDate: '2027-01-29' };
    const sprint = await post(`${projectUrl}/ACM/sprints`, { name: 'Foreign sprint', ...period });
    await kit
      .send('put', `${projectUrl}/ACM/issues/${issue.body.id}/backlog-position`, owner.cookie)
      .send({ sprintId: sprint.body.id, afterIssueId: null })
      .expect(204);
    await kit
      .send('post', `${projectUrl}/ACM/sprints/${sprint.body.id}/start`, owner.cookie)
      .send({ goal: 'Ship', ...period })
      .expect(200);
    const assignee = await prisma.user.findFirstOrThrow({ where: { email: member.email } });
    await kit
      .send('patch', `${projectUrl}/ACM/issues/${issue.body.key}`, owner.cookie)
      .send({ assigneeId: assignee.id })
      .expect(200);
    await kit
      .send('get', `${projectUrl}/ACM/sprints/${sprint.body.id}/pulse`, owner.cookie)
      .expect(200);
    return { organizationId: organization.id, before: await storedPulseOf(organization.id) };
  };

  beforeAll(async () => {
    app = await createTestApp({ e2eClock: true });
    prisma = app.get(PrismaService);
    acme = await createAcme();
  });

  afterAll(async () => {
    await app.close();
  });

  /** The zone and the kinds of the reasons of the three active sprints, and the added points. */
  const scenarios = async (at: Date) => {
    const shown: Record<string, unknown> = {};
    for (const key of ['SHOP', 'MOB', 'WEB']) {
      const { zone, reasons } = await pulseOf(key, at);
      shown[key] = [zone, reasons.map((reason) => reason.kind)];
    }
    return shown;
  };

  const SCENARIOS = {
    SHOP: ['steady', []],
    MOB: ['skip', ['flow', 'pace', 'confidence']],
    WEB: ['skip', ['scope', 'pace', 'confidence']],
  };

  // 2027-01-11 is a Monday.
  it('ends the history on Friday when the command runs on Monday just after midnight', async () => {
    const monday = msk('2027-01-11T00:30:00');

    await loadAt(monday);

    const last = await lastDays();
    expect(last).toMatchObject({
      activity: '2027-01-08',
      comments: '2027-01-08',
      notifications: '2027-01-08',
      checkIn: '2027-01-08',
      snapshot: '2027-01-08',
    });
    expect(Object.values(last).every((day) => day! < '2027-01-11')).toBe(true);
    expect(await scenarios(monday)).toEqual(SCENARIOS);
    const [mobile] = (await pulseOf('MOB', monday)).reasons;
    const [web] = (await pulseOf('WEB', monday)).reasons;

    expect(mobile).toMatchObject({
      kind: 'flow',
      issues: [
        { title: 'Push-уведомления о статусе заказа', state: 'blocked' },
        { title: 'Оплата по СБП из приложения', state: 'blocked' },
        { title: 'Галерея фото в карточке товара', state: 'stale' },
      ],
    });
    expect(web).toMatchObject({ kind: 'scope', added: { size: 15 } });
  });

  it.each([
    ['late on Friday', '2027-01-15T23:30:00'],
    ['on Saturday', '2027-01-16T12:00:00'],
    ['on Sunday', '2027-01-17T12:00:00'],
  ])('keeps the zones and the reasons when the command runs %s', async (_, moment) => {
    const at = msk(moment);

    await loadAt(at);

    expect(await scenarios(at)).toEqual(SCENARIOS);
  });

  it('leaves the check-in of today to the reader, also when the demo is a week old', async () => {
    const wednesday = msk('2027-01-13T12:00:00');
    const nextWednesday = msk('2027-01-20T12:00:00');
    await loadAt(wednesday);
    expect(await scenarios(wednesday)).toEqual(SCENARIOS);
    const sprint = await prisma.sprint.findFirstOrThrow({
      where: { status: 'active', project: { organizationId: DEMO_ORGANIZATION.id, key: 'SHOP' } },
    });
    const url = `${demoUrl}/projects/SHOP/sprints/${sprint.id}/check-ins`;
    const asOfWednesday = (method: 'get' | 'post', path: string) => {
      const agent = request(app.getHttpServer());
      return agent[method](path)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie)
        .set('X-Takt-Now', wednesday.toISOString());
    };

    const digest = await asOfWednesday('get', url).expect(200);
    expect(digest.body).toMatchObject({ date: '2027-01-13', checkIns: [] });
    const mine = await asOfWednesday('get', `${url}/mine`).expect(200);
    expect(mine.body).toEqual({ canCheckIn: true, checkIn: null });
    await asOfWednesday('post', url)
      .send({ doneText: 'Done', planText: 'Plan', blockersText: null, confidence: 4 })
      .expect(201);

    await loadAt(nextWednesday);

    expect(await scenarios(nextWednesday)).toEqual(SCENARIOS);
    // The check-in of the reader went with the previous demo.
    expect(await lastDays()).toMatchObject({ checkIn: '2027-01-19', snapshot: '2027-01-19' });
  });

  describe('the completed sprints of SHOP', () => {
    const shopUrl = `${demoUrl}/projects/SHOP`;
    const read = async <T>(path: string) => {
      const res = await request(app.getHttpServer())
        .get(`${shopUrl}${path}`)
        .set('Cookie', cookie)
        .expect(200);
      return res.body as T;
    };

    beforeAll(async () => {
      await loadAt(msk('2027-01-13T12:00:00'));
    });

    it('lists three sprints with their goals and final Pulse', async () => {
      const history = await read<SprintHistoryResponse>('/sprints');

      // From the last completed to the first.
      expect(history.sprints.map((item) => item.sprint.name)).toEqual([
        'SHOP: оплата заказов',
        'SHOP: корзина и оформление',
        'SHOP: каталог',
      ]);
      for (const item of history.sprints) {
        expect(item.sprint.goal).not.toBeNull();
        expect(item.finalPulse).not.toBeNull();
      }
    });

    it('shows the committed and completed points of each sprint in velocity', async () => {
      const { sprints } = await read<VelocityReportResponse>('/sprints/velocity');

      expect(sprints.map((s) => [s.committedPoints, s.completedPoints])).toEqual([
        [31, 28],
        [31, 36],
        [34, 26],
      ]);
    });

    it('has a burndown that moves over the days and a change of the scope', async () => {
      for (const number of [1, 2, 3]) {
        const burndown = await read<SprintBurndownResponse>(`/sprints/${number}/burndown`);
        const remaining = burndown.days.flatMap((day) => (day.working ? [day.remaining] : []));

        expect(remaining).toHaveLength(10);
        expect(new Set(remaining).size).toBeGreaterThanOrEqual(4);
        expect(burndown.scopeChanges.length).toBeGreaterThan(0);
      }
    });

    it('has check-ins of the whole team and a Pulse for every working day', async () => {
      const sprints = await prisma.sprint.findMany({
        where: { status: 'completed', project: { organizationId: DEMO_ORGANIZATION.id } },
      });
      expect(sprints).toHaveLength(3);
      for (const { id: sprintId } of sprints) {
        expect(await prisma.checkIn.count({ where: { sprintId } })).toBe(50);
        expect(await prisma.pulseSnapshot.count({ where: { sprintId } })).toBe(10);
      }
    });

    it('tells the facts of each sprint above a retro board with cards in every column', async () => {
      for (const number of [1, 2, 3]) {
        const replay = await read<SprintReplayResponse>(`/sprints/${number}/retro/replay`);
        const scored = replay.cardiogram!.days.filter((day) => day.score !== null);
        expect(scored).toHaveLength(10);
        expect(replay.confidenceTrend.filter((day) => day.averageConfidence !== null)).toHaveLength(
          10,
        );
        expect(replay.blocked.total).toBeGreaterThan(0);

        const { cards } = await read<RetroResponse>(`/sprints/${number}/retro`);
        expect(new Set(cards.map((card) => card.column))).toEqual(
          new Set(['went_well', 'went_wrong', 'try_next']),
        );
      }
    });
    it('leaves estimated issues in the backlog of every project, with epics and labels', async () => {
      const projects = await prisma.project.findMany({
        where: { organizationId: DEMO_ORGANIZATION.id },
      });
      const filled: Record<string, Record<string, boolean>> = {};
      for (const { id: projectId, key } of projects) {
        const issues = await prisma.issue.findMany({
          where: { projectId },
          include: { labels: true },
        });
        const backlog = issues.filter(
          (issue) => issue.sprintId === null && issue.status === 'backlog' && issue.type !== 'epic',
        );
        filled[key] = {
          estimatedBacklog: backlog.filter((issue) => issue.storyPoints !== null).length > 2,
          epics: issues.some((issue) => issue.type === 'epic'),
          issuesOfEpics: issues.filter((issue) => issue.parentId !== null).length > 3,
          labels: issues.filter((issue) => issue.labels.length > 0).length > 3,
          descriptions: issues.filter((issue) => issue.description !== null).length > 2,
          comments: (await prisma.comment.count({ where: { issue: { projectId } } })) > 1,
        };
      }
      const all = {
        estimatedBacklog: true,
        epics: true,
        issuesOfEpics: true,
        labels: true,
        descriptions: true,
        comments: true,
      };
      expect(filled).toEqual({ SHOP: all, MOB: all, WEB: all });
    });

    it('leaves the reader only the notifications of the last working day unread', async () => {
      const { notifications, unreadCount } = (
        await request(app.getHttpServer())
          .get(`${demoUrl}/notifications`)
          .set('Cookie', cookie)
          .expect(200)
      ).body as NotificationsResponse;
      const unread = notifications.filter((item) => item.readAt === null);

      expect(unreadCount).toBe(unread.length);
      expect(unread.length).toBeGreaterThan(1);
      // The load of this block ran on Wednesday, the 13th.
      expect(new Set(unread.map((item) => mskDay(new Date(item.createdAt))))).toEqual(
        new Set(['2027-01-12']),
      );
      expect(notifications.length).toBeGreaterThan(unread.length);
    });
  });

  it('leaves another organization with an active sprint as it was after many loads', async () => {
    // The tests above have loaded the demo many times. Alone, this test loads it twice itself.
    for (let missing = 2 - loadsAfterAcme; missing > 0; missing -= 1) {
      await loadAt(msk('2027-01-11T00:30:00'));
    }
    expect(await storedPulseOf(acme.organizationId)).toEqual(acme.before);
  });
});

describe('createSeedContext', () => {
  it('loads the demo without filling the queues of mails and recalculations', async () => {
    const seed = await createSeedContext();
    await seed.init();
    try {
      const prisma = seed.get(PrismaService);
      const recipient = uniqueEmail('seed-queue');
      /**
       * Jobs of pg-boss for this test, and the schedules of the app. No other test file makes
       * schedules with these names.
       */
      const queued = async () => {
        const [schema] = await prisma.$queryRaw<{ exists: boolean }[]>`
          SELECT to_regclass('pgboss.job') IS NOT NULL AS "exists"`;
        if (!schema!.exists) return { jobs: 0, schedules: 0 };
        const [counts] = await prisma.$queryRaw<{ jobs: number; schedules: number }[]>`
          SELECT
            (SELECT count(*)::int FROM pgboss.job
              WHERE data::text LIKE ${`%${recipient}%`}
                 OR data::text LIKE ${`%${DEMO_ORGANIZATION.id}%`}) AS jobs,
            (SELECT count(*)::int FROM pgboss.schedule
              WHERE name IN ('expire-invitations', 'pulse-snapshots')) AS schedules`;
        return counts!;
      };
      await loadDemo(seed, new Date(), SHORT_STORY);
      // What a longer story would send goes the same way.
      await seed
        .get(MailQueue, { strict: false })
        .enqueue(new VerifyEmailMessage(recipient, 'http://localhost:3000', MailLocales.Ru));
      await seed.get(PulseRecalculationQueue, { strict: false }).enqueue({
        organizationId: DEMO_ORGANIZATION.id,
        projectId: newId(),
        sprintId: newId(),
        day: CalendarDate.parse('2027-01-04'),
      });

      expect(await queued()).toEqual({ jobs: 0, schedules: 0 });
      expect(seed.get(JobScheduler, { strict: false })).toBeInstanceOf(ManualJobScheduler);
      expect(seed.get(ObjectStorage, { strict: false })).toBeInstanceOf(InMemoryObjectStorage);
    } finally {
      await seed.close();
    }
  });
});
