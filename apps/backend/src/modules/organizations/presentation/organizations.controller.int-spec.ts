import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  myOrganizationsResponseSchema,
  organizationResponseSchema,
  slugAvailabilityResponseSchema,
} from '@takt/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, setCookies, signUpBody } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { organizationTestKit, uniqueSlug } from '../../../../test/organization-test-helpers.js';

describe('organizations (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const kit = () => organizationTestKit(app);

  const signUp = async (overrides: Record<string, unknown> = {}) => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(signUpBody(overrides))
      .expect(200);
    return setCookies(res);
  };
  const create = (cookie: string[], body: unknown) =>
    request(app.getHttpServer())
      .post('/api/organizations')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send(body as object);
  const list = (cookie: string[]) =>
    request(app.getHttpServer()).get('/api/organizations').set('Cookie', cookie);
  const availability = (cookie: string[], query: Record<string, string>) =>
    request(app.getHttpServer())
      .get('/api/organizations/slug-availability')
      .query(query)
      .set('Cookie', cookie);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/organizations', () => {
    it('creates an organization where the creator is the Owner with her time zone', async () => {
      const cookie = await signUp({ timezone: 'Europe/Moscow' });
      const slug = uniqueSlug();

      const res = await create(cookie, { name: 'Acme', slug }).expect(201);

      expect(organizationResponseSchema.parse(res.body)).toMatchObject({
        name: 'Acme',
        slug,
        logoUrl: null,
        timezone: 'Europe/Moscow',
        workingDays: [1, 2, 3, 4, 5],
        membersCanCreateProjects: true,
        role: 'owner',
      });
    });

    it('trims spaces around the name', async () => {
      const cookie = await signUp();

      const res = await create(cookie, { name: '  Acme  ', slug: uniqueSlug() }).expect(201);

      expect(res.body.name).toBe('Acme');
    });

    it('requires a session', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/organizations')
        .set('Origin', ORIGIN)
        .send({ name: 'Acme', slug: uniqueSlug() });

      expect(res.status).toBe(401);
    });

    it.each([
      ['one character', 'A'],
      ['65 characters', 'a'.repeat(65)],
      ['only spaces', '     '],
    ])('rejects a name of %s and creates nothing', async (_label, name) => {
      const cookie = await signUp();

      await create(cookie, { name, slug: uniqueSlug() }).expect(400);

      expect((await list(cookie).expect(200)).body).toEqual([]);
    });

    it('accepts the slug acme-2', async () => {
      const cookie = await signUp();
      const slug = `acme-2-${randomUUID().slice(0, 8)}`;

      const res = await create(cookie, { name: 'Acme', slug }).expect(201);

      expect(res.body.slug).toBe(slug);
    });

    it.each(['Acme', 'ac', '-acme', 'acme-', 'ac--me', 'acme_team'])(
      'rejects the slug %s with INVALID_SLUG',
      async (slug) => {
        const cookie = await signUp();

        const res = await create(cookie, { name: 'Acme', slug }).expect(400);

        expect(apiErrorSchema.parse(res.body).code).toBe('INVALID_SLUG');
      },
    );

    it('rejects a slug that another organization uses with SLUG_TAKEN', async () => {
      const slug = uniqueSlug();
      await create(await signUp(), { name: 'Acme', slug }).expect(201);

      const res = await create(await signUp(), { name: 'Other', slug }).expect(409);

      expect(apiErrorSchema.parse(res.body).code).toBe('SLUG_TAKEN');
    });

    it('creates exactly one organization when two requests use the same slug at once', async () => {
      const slug = uniqueSlug();
      const [first, second] = [await signUp(), await signUp()];

      const results = await Promise.all([
        create(first, { name: 'Acme', slug }),
        create(second, { name: 'Acme', slug }),
      ]);

      expect(results.map((res) => res.status).toSorted()).toEqual([201, 409]);
      const loser = results.find((res) => res.status === 409)!;
      expect(apiErrorSchema.parse(loser.body).code).toBe('SLUG_TAKEN');
      expect(await prisma.organization.count({ where: { slug } })).toBe(1);
    });
  });

  describe('GET /api/organizations', () => {
    it('is empty after sign-up', async () => {
      const cookie = await signUp();

      const res = await list(cookie).expect(200);

      expect(res.body).toEqual([]);
    });

    it('lists the organization with the role of the user', async () => {
      const cookie = await signUp();
      const slug = uniqueSlug();
      const created = await create(cookie, { name: 'Acme', slug }).expect(201);

      const res = await list(cookie).expect(200);

      expect(myOrganizationsResponseSchema.parse(res.body)).toEqual([
        { id: created.body.id, name: 'Acme', slug, logoUrl: null, role: 'owner' },
      ]);
    });
  });

  describe('GET /api/organizations/slug-availability', () => {
    it('reports a free slug', async () => {
      const cookie = await signUp();
      const slug = uniqueSlug();

      const res = await availability(cookie, { slug }).expect(200);

      expect(slugAvailabilityResponseSchema.parse(res.body)).toEqual({
        slug,
        available: true,
        suggestion: null,
      });
    });

    it('reports a taken slug and suggests the first free suffix', async () => {
      const cookie = await signUp();
      const slug = uniqueSlug();
      await create(cookie, { name: 'Acme', slug }).expect(201);
      await create(cookie, { name: 'Acme 2', slug: `${slug}-2` }).expect(201);

      const res = await availability(cookie, { slug }).expect(200);

      expect(res.body).toEqual({ slug, available: false, suggestion: `${slug}-3` });
    });

    it('counts the own slug of the organization as free', async () => {
      const cookie = await signUp();
      const slug = uniqueSlug();
      const created = await create(cookie, { name: 'Acme', slug }).expect(201);

      const res = await availability(cookie, { slug, organizationId: created.body.id }).expect(200);

      expect(res.body.available).toBe(true);
    });

    it('rejects a slug with a broken format with INVALID_SLUG', async () => {
      const cookie = await signUp();

      const res = await availability(cookie, { slug: 'Ac' }).expect(400);

      expect(apiErrorSchema.parse(res.body).code).toBe('INVALID_SLUG');
    });

    it('requires a session', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/organizations/slug-availability')
        .query({ slug: 'acme' });

      expect(res.status).toBe(401);
    });
  });

  describe('settings', () => {
    it('lets an Admin change the name, the time zone and the working days', async () => {
      const { signUp, createOrganization, addMember, send } = kit();
      const owner = await signUp();
      const org = await createOrganization(owner.cookie);
      const admin = await signUp();
      await addMember(org.id, admin.email, 'admin');

      const res = await send('patch', `/api/organizations/${org.id}`, admin.cookie)
        .send({ name: 'Acme Inc', timezone: 'Asia/Tokyo', workingDays: [1, 2, 3, 4] })
        .expect(200);

      expect(organizationResponseSchema.parse(res.body)).toMatchObject({
        name: 'Acme Inc',
        timezone: 'Asia/Tokyo',
        workingDays: [1, 2, 3, 4],
        role: 'admin',
      });
    });

    it('lets a Member read the settings', async () => {
      const { signUp, createOrganization, addMember, send } = kit();
      const owner = await signUp();
      const org = await createOrganization(owner.cookie);
      const boris = await signUp();
      await addMember(org.id, boris.email, 'member');

      const res = await send('get', `/api/organizations/${org.id}`, boris.cookie).expect(200);

      expect(organizationResponseSchema.parse(res.body)).toMatchObject({
        id: org.id,
        role: 'member',
      });
    });

    it('refuses a Member who changes the name', async () => {
      const { signUp, createOrganization, addMember, send } = kit();
      const owner = await signUp();
      const org = await createOrganization(owner.cookie);
      const boris = await signUp();
      await addMember(org.id, boris.email, 'member');

      const res = await send('patch', `/api/organizations/${org.id}`, boris.cookie)
        .send({ name: 'Hacked' })
        .expect(403);

      expect(apiErrorSchema.parse(res.body).code).toBe('FORBIDDEN_ROLE');
    });

    it.each([
      ['empty working days', { workingDays: [] }],
      ['an unknown time zone', { timezone: 'Mars/Base' }],
    ])('rejects %s and keeps the settings', async (_label, body) => {
      const { signUp, createOrganization, send } = kit();
      const owner = await signUp();
      const org = await createOrganization(owner.cookie);

      await send('patch', `/api/organizations/${org.id}`, owner.cookie).send(body).expect(400);

      const res = await send('get', `/api/organizations/${org.id}`, owner.cookie).expect(200);
      expect(res.body.workingDays).toEqual([1, 2, 3, 4, 5]);
      expect(res.body.timezone).toBe('Europe/Moscow');
    });

    it('rejects a slug with a broken format with INVALID_SLUG', async () => {
      const { signUp, createOrganization, send } = kit();
      const owner = await signUp();
      const org = await createOrganization(owner.cookie);

      const res = await send('patch', `/api/organizations/${org.id}`, owner.cookie)
        .send({ slug: 'Ac' })
        .expect(400);

      expect(apiErrorSchema.parse(res.body).code).toBe('INVALID_SLUG');
    });

    it('rejects a slug of another organization with SLUG_TAKEN', async () => {
      const { signUp, createOrganization, send } = kit();
      const owner = await signUp();
      const org = await createOrganization(owner.cookie);
      const other = await createOrganization((await signUp()).cookie);

      const res = await send('patch', `/api/organizations/${org.id}`, owner.cookie)
        .send({ slug: other.slug })
        .expect(409);

      expect(apiErrorSchema.parse(res.body).code).toBe('SLUG_TAKEN');
    });

    it('frees the old slug after the change', async () => {
      const { signUp, createOrganization, send } = kit();
      const owner = await signUp();
      const org = await createOrganization(owner.cookie);
      const newSlug = uniqueSlug();

      await send('patch', `/api/organizations/${org.id}`, owner.cookie)
        .send({ slug: newSlug })
        .expect(200);

      const again = await create(owner.cookie, { name: 'Again', slug: org.slug }).expect(201);
      expect(again.body.slug).toBe(org.slug);
    });

    it('rejects an empty change', async () => {
      const { signUp, createOrganization, send } = kit();
      const owner = await signUp();
      const org = await createOrganization(owner.cookie);

      const res = await send('patch', `/api/organizations/${org.id}`, owner.cookie).send({});
      expect(res.status).toBe(400);
    });
  });

  describe('PUT /api/organizations/:orgId/visit', () => {
    it('moves the visited organization to the top of the list', async () => {
      const { signUp, createOrganization, send } = kit();
      const anna = await signUp();
      const acme = await createOrganization(anna.cookie, 'Acme');
      const beta = await createOrganization(anna.cookie, 'Beta');
      await send('put', `/api/organizations/${acme.id}/visit`, anna.cookie).expect(204);
      await send('put', `/api/organizations/${beta.id}/visit`, anna.cookie).expect(204);
      expect((await list(anna.cookie)).body.map((o: { name: string }) => o.name)).toEqual([
        'Beta',
        'Acme',
      ]);

      await send('put', `/api/organizations/${acme.id}/visit`, anna.cookie).expect(204);

      expect((await list(anna.cookie)).body.map((o: { name: string }) => o.name)).toEqual([
        'Acme',
        'Beta',
      ]);
    });

    it('puts an organization that was never opened after the opened ones, by name', async () => {
      const { signUp, createOrganization, send } = kit();
      const anna = await signUp();
      const acme = await createOrganization(anna.cookie, 'Acme');
      await createOrganization(anna.cookie, 'Gamma');
      const beta = await createOrganization(anna.cookie, 'Beta');
      await send('put', `/api/organizations/${acme.id}/visit`, anna.cookie).expect(204);
      await send('put', `/api/organizations/${beta.id}/visit`, anna.cookie).expect(204);

      const res = await list(anna.cookie).expect(200);

      expect(res.body.map((o: { name: string }) => o.name)).toEqual(['Beta', 'Acme', 'Gamma']);
    });

    it('leaves a removed member out of the list', async () => {
      const { signUp, createOrganization, addMember, prisma } = kit();
      const owner = await signUp();
      const org = await createOrganization(owner.cookie);
      const boris = await signUp();
      await addMember(org.id, boris.email, 'member');
      expect((await list(boris.cookie)).body).toHaveLength(1);
      await prisma.membership.updateMany({
        where: { organizationId: org.id, role: 'member' },
        data: { status: 'removed', removedAt: new Date() },
      });

      expect((await list(boris.cookie).expect(200)).body).toEqual([]);
    });
  });

  describe('a name that cannot be stored', () => {
    it('answers 400 for NUL in the name of a new organization and creates nothing', async () => {
      const cookie = await signUp();
      const slug = uniqueSlug();

      await create(cookie, { name: 'а\u0000б', slug }).expect(400);

      expect((await list(cookie).expect(200)).body).toEqual([]);
      await create(cookie, { name: 'аб', slug }).expect(201);
    });

    it('answers 400 for NUL in the new name and keeps the old one', async () => {
      const { createOrganization, send } = kit();
      const cookie = await signUp();
      const org = await createOrganization(cookie);
      const rename = (name: string) =>
        send('patch', `/api/organizations/${org.id}`, cookie).send({ name });

      await rename('а\u0000б').expect(400);

      expect((await list(cookie).expect(200)).body).toMatchObject([{ name: 'Acme' }]);
      await rename('аб').expect(200);
    });
  });
});
