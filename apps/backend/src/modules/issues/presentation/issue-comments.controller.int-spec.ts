import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema } from '@takt/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PASSWORD } from '../../../../test/auth-helpers.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';

const paragraph = (...content: object[]) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content }],
});
const text = (value: string, marks?: object[]) => ({
  type: 'text',
  text: value,
  ...(marks && { marks }),
});
const mention = (id: string, label: string) => ({ type: 'mention', attrs: { id, label } });

describe('issue comments (integration)', () => {
  let app: INestApplication;
  let kit: ReturnType<typeof organizationTestKit>;

  beforeAll(async () => {
    app = await createTestApp();
    kit = organizationTestKit(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /**
   * "Acme" with Owner Anna, Lead of `TKT` with the issues TKT-1 and TKT-2.
   * Gleb is a Member and Dina a Viewer of `TKT`, Vera is a Member of `TKT` who can leave,
   * Boris and Pavel are members of "Acme" outside the project.
   */
  const world = async () => {
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    const [boris, vera, gleb, dina, pavel] = await Promise.all(
      ['Борис', 'Вера', 'Глеб', 'Дина', 'Павел'].map((name) => kit.signUp({ name })),
    );
    for (const user of [boris, vera, gleb, dina, pavel]) {
      await kit.addMember(org.id, user!.email, 'member');
    }
    const projectUrl = `/api/organizations/${org.id}/projects/TKT`;
    await kit
      .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
      .send({ name: 'TKT', key: 'TKT' })
      .expect(201);
    for (const [user, role] of [
      [gleb, 'member'],
      [dina, 'viewer'],
      [vera, 'member'],
    ] as const) {
      await kit
        .send('post', `${projectUrl}/members`, anna.cookie)
        .send({ membershipId: await kit.membershipIdOf(org.id, user!.email), role })
        .expect(201);
    }
    for (const title of ['Первая', 'Вторая']) {
      await kit
        .send('post', `${projectUrl}/issues`, anna.cookie)
        .send({ type: 'task', title })
        .expect(201);
    }
    const userId = async (email: string) =>
      (await kit.prisma.user.findFirstOrThrow({ where: { email } })).id;
    const url = (ref = 'TKT-1') => `${projectUrl}/issues/${ref}/comments`;
    const post = (cookie: string[], body: unknown, ref = 'TKT-1') =>
      kit.send('post', url(ref), cookie).send(body as object);
    const patch = (cookie: string[], id: string, body: unknown, ref = 'TKT-1') =>
      kit.send('patch', `${url(ref)}/${id}`, cookie).send(body as object);
    const remove = (cookie: string[], id: string, ref = 'TKT-1') =>
      kit.send('delete', `${url(ref)}/${id}`, cookie);
    const list = (cookie: string[], ref = 'TKT-1') => kit.send('get', url(ref), cookie);
    return {
      org,
      anna,
      boris: boris!,
      vera: vera!,
      gleb: gleb!,
      dina: dina!,
      pavel: pavel!,
      post,
      patch,
      remove,
      list,
      userId,
    };
  };

  describe('history', () => {
    it('adds no activity row when a comment is added, edited and deleted', async () => {
      const w = await world();
      const count = () => kit.prisma.activityEvent.count({ where: { organizationId: w.org.id } });
      const before = await count();

      const { body } = await w.post(w.vera.cookie, { body: paragraph(text('Hi')) }).expect(201);
      await w.patch(w.vera.cookie, body.id, { body: paragraph(text('Edited')) }).expect(200);
      await w.remove(w.vera.cookie, body.id).expect(204);

      expect(before).toBe(2);
      expect(await count()).toBe(before);
    });
  });

  describe('POST .../comments', () => {
    it('lets a Member comment and answers with the comment and its author', async () => {
      const w = await world();

      const res = await w.post(w.gleb.cookie, { body: paragraph(text('Looks good')) }).expect(201);

      expect(res.body).toMatchObject({
        body: paragraph(text('Looks good')),
        author: { userId: await w.userId(w.gleb.email), name: 'Глеб', formerMember: false },
        mentionedUserIds: [],
        editedAt: null,
      });
    });

    it('lets an implicit Viewer comment', async () => {
      const w = await world();

      const res = await w.post(w.pavel.cookie, { body: paragraph(text('A question')) }).expect(201);

      expect(res.body.author.name).toBe('Павел');
    });

    it('answers 404 ISSUE_NOT_FOUND for an issue that does not exist', async () => {
      const w = await world();

      const res = await w
        .post(w.anna.cookie, { body: paragraph(text('Hi')) }, 'TKT-99')
        .expect(404);

      expect(apiErrorSchema.parse(res.body).code).toBe('ISSUE_NOT_FOUND');
    });

    it('accepts bold text and a link', async () => {
      const w = await world();
      const body = paragraph(
        text('See ', [{ type: 'bold' }]),
        text('docs', [{ type: 'link', attrs: { href: 'https://example.com' } }]),
      );

      const res = await w.post(w.anna.cookie, { body }).expect(201);

      expect(res.body.body).toEqual(body);
    });

    it.each([
      ['an empty document', paragraph()],
      ['a document of blanks', paragraph(text('   '))],
      [
        'a javascript link',
        paragraph(text('x', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }])),
      ],
      ['a document above 64 KB', paragraph(text('я'.repeat(40_000)))],
    ])('answers 400 for %s', async (_name, body) => {
      const w = await world();

      const res = await w.post(w.anna.cookie, { body }).expect(400);

      expect(res.status).toBe(400);
    });

    it('saves each mentioned project member once and answers with their ids', async () => {
      const w = await world();
      const vera = await w.userId(w.vera.email);
      const dina = await w.userId(w.dina.email);
      const body = paragraph(
        mention(vera, 'Вера'),
        text(' '),
        mention(vera, 'Вера'),
        mention(dina, 'Дина'),
      );

      const res = await w.post(w.anna.cookie, { body }).expect(201);

      expect(res.body.mentionedUserIds).toEqual([vera, dina]);
    });

    it('keeps the mention of an Owner outside the project in the text only', async () => {
      const w = await world();
      await kit.prisma.membership.updateMany({
        where: { id: await kit.membershipIdOf(w.org.id, w.boris.email) },
        data: { role: 'owner' },
      });
      const boris = await w.userId(w.boris.email);
      const body = paragraph(text('cc '), mention(boris, 'Борис'));

      const res = await w.post(w.anna.cookie, { body }).expect(201);

      expect(res.body.body).toEqual(body);
      expect(res.body.mentionedUserIds).toEqual([]);
    });
  });
  describe('GET .../comments', () => {
    it('lists comments from the oldest to the newest', async () => {
      const w = await world();
      await w.post(w.anna.cookie, { body: paragraph(text('First')) }).expect(201);
      await w.post(w.vera.cookie, { body: paragraph(text('Second')) }).expect(201);

      const res = await w.list(w.gleb.cookie).expect(200);

      expect(res.body.map((comment: { author: { name: string } }) => comment.author.name)).toEqual([
        'Анна',
        'Вера',
      ]);
    });

    it('answers an empty list for an issue without comments', async () => {
      const w = await world();
      await w.post(w.anna.cookie, { body: paragraph(text('Other issue')) }, 'TKT-1').expect(201);

      const res = await w.list(w.anna.cookie, 'TKT-2').expect(200);

      expect(res.body).toEqual([]);
    });

    it('answers 404 ISSUE_NOT_FOUND for an issue that does not exist', async () => {
      const w = await world();

      const res = await w.list(w.anna.cookie, 'TKT-99').expect(404);

      expect(apiErrorSchema.parse(res.body).code).toBe('ISSUE_NOT_FOUND');
    });

    it('keeps the comment of an author who was removed from the organization and marks them', async () => {
      const w = await world();
      await w.post(w.vera.cookie, { body: paragraph(text('Before leaving')) }).expect(201);
      await kit
        .send(
          'delete',
          `/api/organizations/${w.org.id}/members/${await kit.membershipIdOf(w.org.id, w.vera.email)}`,
          w.anna.cookie,
        )
        .expect(204);

      const res = await w.list(w.anna.cookie).expect(200);

      expect(res.body).toHaveLength(1);
      expect(res.body[0].author).toMatchObject({ name: 'Вера', formerMember: true });
    });

    it('shows no author for a comment of a user who deleted the account', async () => {
      const w = await world();
      await w.post(w.gleb.cookie, { body: paragraph(text('Bye')) }).expect(201);
      await kit.send('delete', '/api/me', w.gleb.cookie).send({ password: PASSWORD }).expect(204);

      const res = await w.list(w.anna.cookie).expect(200);

      expect(res.body).toHaveLength(1);
      expect(res.body[0].author).toBeNull();
    });
  });

  describe('PATCH .../comments/:commentId', () => {
    const created = async (w: Awaited<ReturnType<typeof world>>, cookie = w.vera.cookie) =>
      (await w.post(cookie, { body: paragraph(text('Old')) }).expect(201)).body as {
        id: string;
        createdAt: string;
      };

    it('lets the author change the text and records the time of the edit', async () => {
      const w = await world();
      const comment = await created(w);

      const res = await w
        .patch(w.vera.cookie, comment.id, { body: paragraph(text('New')) })
        .expect(200);

      expect(res.body.body).toEqual(paragraph(text('New')));
      expect(res.body.editedAt).not.toBeNull();
      expect(res.body.createdAt).toBe(comment.createdAt);
      expect(res.body.author.name).toBe('Вера');
    });

    it('answers 403 COMMENT_NOT_AUTHOR to an Owner and keeps the text', async () => {
      const w = await world();
      const comment = await created(w);

      const res = await w
        .patch(w.anna.cookie, comment.id, { body: paragraph(text('Mine')) })
        .expect(403);

      expect(apiErrorSchema.parse(res.body).code).toBe('COMMENT_NOT_AUTHOR');
      const [stored] = (await w.list(w.vera.cookie).expect(200)).body;
      expect(stored.body).toEqual(paragraph(text('Old')));
    });

    it('answers 404 COMMENT_NOT_FOUND for a deleted comment', async () => {
      const w = await world();
      const comment = await created(w);
      await w.remove(w.vera.cookie, comment.id).expect(204);

      const res = await w
        .patch(w.vera.cookie, comment.id, { body: paragraph(text('New')) })
        .expect(404);

      expect(apiErrorSchema.parse(res.body).code).toBe('COMMENT_NOT_FOUND');
    });

    it('answers 404 COMMENT_NOT_FOUND for a comment of another issue', async () => {
      const w = await world();
      const comment = await created(w);

      const res = await w
        .patch(w.vera.cookie, comment.id, { body: paragraph(text('New')) }, 'TKT-2')
        .expect(404);

      expect(apiErrorSchema.parse(res.body).code).toBe('COMMENT_NOT_FOUND');
    });

    it('answers 404 COMMENT_NOT_FOUND for an id that is not a UUID', async () => {
      const w = await world();

      const res = await w.patch(w.vera.cookie, 'abc', { body: paragraph(text('New')) }).expect(404);

      expect(apiErrorSchema.parse(res.body).code).toBe('COMMENT_NOT_FOUND');
    });

    it('replaces the mention of Vera with the mention of Dina', async () => {
      const w = await world();
      const vera = await w.userId(w.vera.email);
      const dina = await w.userId(w.dina.email);
      const first = await w
        .post(w.anna.cookie, { body: paragraph(mention(vera, 'Вера')) })
        .expect(201);
      expect(first.body.mentionedUserIds).toEqual([vera]);

      const res = await w
        .patch(w.anna.cookie, first.body.id, { body: paragraph(mention(dina, 'Дина')) })
        .expect(200);

      expect(res.body.mentionedUserIds).toEqual([dina]);
    });

    it('answers 400 for an empty text', async () => {
      const w = await world();
      const comment = await created(w);

      const res = await w.patch(w.vera.cookie, comment.id, { body: paragraph(text(' ')) });

      expect(res.status).toBe(400);
    });
  });

  describe('DELETE .../comments/:commentId', () => {
    it('lets the author delete the comment and removes it from the list', async () => {
      const w = await world();
      const { body } = await w.post(w.vera.cookie, { body: paragraph(text('Bye')) }).expect(201);

      await w.remove(w.vera.cookie, body.id).expect(204);

      expect((await w.list(w.anna.cookie).expect(200)).body).toEqual([]);
    });

    it('answers 403 COMMENT_NOT_AUTHOR to the Lead and keeps the comment', async () => {
      const w = await world();
      const { body } = await w.post(w.vera.cookie, { body: paragraph(text('Stay')) }).expect(201);

      const res = await w.remove(w.anna.cookie, body.id).expect(403);

      expect(apiErrorSchema.parse(res.body).code).toBe('COMMENT_NOT_AUTHOR');
      expect((await w.list(w.anna.cookie).expect(200)).body).toHaveLength(1);
    });

    it('answers 404 COMMENT_NOT_FOUND to a second deletion', async () => {
      const w = await world();
      const { body } = await w.post(w.vera.cookie, { body: paragraph(text('Bye')) }).expect(201);
      await w.remove(w.vera.cookie, body.id).expect(204);

      const res = await w.remove(w.vera.cookie, body.id).expect(404);

      expect(apiErrorSchema.parse(res.body).code).toBe('COMMENT_NOT_FOUND');
    });

    it('answers 404 COMMENT_NOT_FOUND for an id that is not a UUID', async () => {
      const w = await world();

      const res = await w.remove(w.vera.cookie, 'abc').expect(404);

      expect(apiErrorSchema.parse(res.body).code).toBe('COMMENT_NOT_FOUND');
    });
  });

  describe('a text that cannot be stored', () => {
    it.each([
      ['NUL', 'а\u0000б'],
      ['a lone surrogate', 'а\ud800б'],
    ])('answers 400 for %s in a paragraph and adds no comment', async (_title, value) => {
      const w = await world();

      await w.post(w.anna.cookie, { body: paragraph(text(value)) }).expect(400);

      expect((await w.list(w.anna.cookie).expect(200)).body).toEqual([]);
      await w.post(w.anna.cookie, { body: paragraph(text('аб')) }).expect(201);
    });
  });
});
