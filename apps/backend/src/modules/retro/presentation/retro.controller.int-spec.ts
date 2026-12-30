import type { INestApplication } from '@nestjs/common';
import { apiErrorSchema, retroCardSchema, retroResponseSchema } from '@takt/contracts';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD } from '../../../../test/auth-helpers.js';
import { createTestApp } from '../../../../test/create-test-app.js';
import { holdUntilBlocking } from '../../../../test/lock-order.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { RetroRepository } from '../application/ports/retro.repository.js';

const codeOf = (body: unknown) => apiErrorSchema.parse(body).code;

describe('retro (integration)', () => {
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
   * "Acme" with Boris (Owner outside `TKT`), Anna (Admin, Lead of `TKT`), Vera (Member of `TKT`)
   * and Gleb (Member outside `TKT`, so an implicit Viewer).
   */
  const world = async () => {
    const [boris, anna, vera, gleb] = await Promise.all([
      kit.signUp({ name: 'Борис' }),
      kit.signUp({ name: 'Анна' }),
      kit.signUp({ name: 'Вера' }),
      kit.signUp({ name: 'Глеб' }),
    ]);
    const org = await kit.createOrganization(boris.cookie);
    await kit.addMember(org.id, anna.email, 'admin');
    await kit.addMember(org.id, vera.email, 'member');
    await kit.addMember(org.id, gleb.email, 'member');
    const project = `/api/organizations/${org.id}/projects/TKT`;
    await kit
      .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
      .send({ name: 'Takt', key: 'TKT' })
      .expect(201);
    const veraMembershipId = await kit.membershipIdOf(org.id, vera.email);
    await kit
      .send('post', `${project}/members`, anna.cookie)
      .send({ membershipId: veraMembershipId, role: 'member', scrumRole: 'developer' })
      .expect(201);

    /** Signs up one more Member of "Acme" and puts them into `TKT`. */
    const projectMember = async (name: string, scrumRole: 'developer' | 'scrum_master') => {
      const person = await kit.signUp({ name });
      await kit.addMember(org.id, person.email, 'member');
      await kit
        .send('post', `${project}/members`, anna.cookie)
        .send({
          membershipId: await kit.membershipIdOf(org.id, person.email),
          role: 'member',
          scrumRole,
        })
        .expect(201);
      return person;
    };

    /** Plans a sprint through the API and puts it into the status straight in the database. */
    const sprint = async (status: 'planned' | 'active' | 'completed' = 'completed', number = 1) => {
      const res = await kit
        .send('post', `${project}/sprints`, anna.cookie)
        .send({ name: `Спринт ${number}`, startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(201);
      const id = (res.body as { id: string }).id;
      await kit.prisma.sprint.update({ where: { id }, data: { status } });
      return id;
    };
    const retroUrl = (number: number | string = 1) => `${project}/sprints/${number}/retro`;
    const read = (cookie: string[], number: number | string = 1) =>
      kit.send('get', retroUrl(number), cookie);
    const add = (cookie: string[], body: object, number: number | string = 1) =>
      kit.send('post', `${retroUrl(number)}/cards`, cookie).send(body);
    const card = (text: string, column = 'went_wrong') => ({ column, text });
    const cardsOf = async (cookie: string[], number: number | string = 1) =>
      retroResponseSchema.parse((await read(cookie, number).expect(200)).body).cards;
    const storedRetros = () => kit.prisma.retro.findMany({ where: { organizationId: org.id } });
    const storedCards = () => kit.prisma.retroCard.findMany({ where: { organizationId: org.id } });

    const cardUrl = (cardId: string, number: number | string = 1) =>
      `${retroUrl(number)}/cards/${cardId}`;
    const edit = (cookie: string[], cardId: string, text: string, number: number | string = 1) =>
      kit.send('patch', cardUrl(cardId, number), cookie).send({ text });
    const remove = (cookie: string[], cardId: string, number: number | string = 1) =>
      kit.send('delete', cardUrl(cardId, number), cookie);
    /** Adds a card through the API. @returns its id */
    const added = async (cookie: string[], text: string) =>
      retroCardSchema.parse((await add(cookie, card(text)).expect(201)).body).id;

    return {
      projectMember,
      cardUrl,
      edit,
      remove,
      added,
      org,
      project,
      boris,
      anna,
      vera,
      gleb,
      veraMembershipId,
      sprint,
      retroUrl,
      read,
      add,
      card,
      cardsOf,
      storedRetros,
      storedCards,
    };
  };

  describe('GET .../sprints/:sprintNumber/retro', () => {
    it('gives a completed sprint without cards its name and an empty list', async () => {
      const w = await world();
      await w.sprint();

      const res = await w.read(w.anna.cookie).expect(200);

      expect(retroResponseSchema.parse(res.body)).toEqual({
        sprint: { number: 1, name: 'Спринт 1' },
        cards: [],
      });
    });

    it('opens the retro when the sprint is completed', async () => {
      const w = await world();
      const sprintId = await w.sprint('planned');
      const issue = await kit
        .send('post', `${w.project}/issues`, w.anna.cookie)
        .send({ type: 'task', title: 'Задача' })
        .expect(201);
      await kit
        .send('put', `${w.project}/issues/${issue.body.id}/backlog-position`, w.anna.cookie)
        .send({ sprintId, afterIssueId: null })
        .expect(204);
      await kit
        .send('post', `${w.project}/sprints/${sprintId}/start`, w.anna.cookie)
        .send({ goal: 'Цель', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(200);
      const refused = await w.read(w.anna.cookie).expect(409);
      expect(codeOf(refused.body)).toBe('SPRINT_NOT_COMPLETED');

      await kit
        .send('post', `${w.project}/sprints/${sprintId}/complete`, w.anna.cookie)
        .send({ openIssuesTo: 'backlog' })
        .expect(200);

      await w.read(w.anna.cookie).expect(200);
    });

    it.each(['99', 'abc', '0'])('answers 404 SPRINT_NOT_FOUND for sprint %s', async (number) => {
      const w = await world();
      await w.sprint();

      const res = await w.read(w.anna.cookie, number).expect(404);

      expect(codeOf(res.body)).toBe('SPRINT_NOT_FOUND');
    });

    it('stores nothing when it is read', async () => {
      const w = await world();
      await w.sprint();

      for (const reader of [w.anna, w.gleb]) {
        const res = await w.read(reader.cookie).expect(200);
        expect(retroResponseSchema.parse(res.body).cards).toEqual([]);
      }

      await expect(w.storedRetros()).resolves.toEqual([]);
    });

    it('hides a project of another organization in the address', async () => {
      const w = await world();
      const beta = await kit.createOrganization(w.boris.cookie, 'Beta');
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, w.boris.cookie)
        .send({ name: 'Beta', key: 'BET' })
        .expect(201);
      const betSprint = await kit
        .send('post', `/api/organizations/${beta.id}/projects/BET/sprints`, w.boris.cookie)
        .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(201);
      await kit.prisma.sprint.update({
        where: { id: (betSprint.body as { id: string }).id },
        data: { status: 'completed' },
      });

      const res = await kit
        .send('get', `/api/organizations/${w.org.id}/projects/BET/sprints/1/retro`, w.boris.cookie)
        .expect(404);

      expect(codeOf(res.body)).toBe('PROJECT_NOT_FOUND');
    });
  });

  describe('POST .../sprints/:sprintNumber/retro/cards', () => {
    it('adds a card of a Member, which the next read shows in its column', async () => {
      const w = await world();
      await w.sprint();

      const res = await w.add(w.vera.cookie, w.card('Долгие сборки')).expect(201);

      const added = retroCardSchema.parse(res.body);
      expect(added).toMatchObject({
        column: 'went_wrong',
        text: 'Долгие сборки',
        author: { name: 'Вера', formerMember: false },
        canEdit: true,
        canDelete: true,
      });
      await expect(w.cardsOf(w.vera.cookie)).resolves.toEqual([added]);
    });

    it('adds a card of an Owner who is not in the project', async () => {
      const w = await world();
      await w.sprint();

      const res = await w.add(w.boris.cookie, w.card('Долгие сборки')).expect(201);

      expect(retroCardSchema.parse(res.body).author).toMatchObject({ name: 'Борис' });
    });

    it('lists the cards from the newest to the oldest', async () => {
      const w = await world();
      await w.sprint();
      await w.add(w.anna.cookie, w.card('Быстрые ревью', 'went_well')).expect(201);
      await w.add(w.vera.cookie, w.card('Долгие сборки')).expect(201);

      const cards = await w.cardsOf(w.anna.cookie);

      expect(cards.map((card) => card.text)).toEqual(['Долгие сборки', 'Быстрые ревью']);
    });

    it('adds a card to a sprint that was completed before the retro existed', async () => {
      const w = await world();
      const sprintId = await w.sprint();
      await kit.prisma.sprint.update({
        where: { id: sprintId },
        data: { completedAt: new Date('2025-01-01T00:00:00Z') },
      });

      await expect(w.cardsOf(w.anna.cookie)).resolves.toEqual([]);
      await w.add(w.anna.cookie, w.card('Долгие сборки')).expect(201);
    });

    it('keeps the cards of one sprint out of the retro of another', async () => {
      const w = await world();
      await w.sprint('completed', 1);
      await w.sprint('completed', 2);
      await w.add(w.vera.cookie, w.card('Долгие сборки'), 1).expect(201);

      await expect(w.cardsOf(w.anna.cookie, 2)).resolves.toEqual([]);
    });

    it('answers 409 to the read and the add in an active and in a planned sprint', async () => {
      const w = await world();
      await w.sprint('active', 1);
      await w.sprint('planned', 2);

      for (const number of [1, 2]) {
        for (const request of [
          w.read(w.anna.cookie, number),
          w.add(w.anna.cookie, w.card('Долгие сборки'), number),
        ]) {
          const res = await request.expect(409);
          expect(codeOf(res.body)).toBe('SPRINT_NOT_COMPLETED');
        }
      }
      await expect(w.storedCards()).resolves.toEqual([]);
    });

    it('answers 404 SPRINT_NOT_FOUND to a card for an unknown sprint', async () => {
      const w = await world();

      const res = await w.add(w.anna.cookie, w.card('Долгие сборки'), 99).expect(404);

      expect(codeOf(res.body)).toBe('SPRINT_NOT_FOUND');
    });

    it.each([
      ['an unknown column', { column: 'ideas', text: 'Долгие сборки' }],
      ['no column', { text: 'Долгие сборки' }],
      ['a text of spaces and line breaks', { column: 'try_next', text: ' \n\n ' }],
      ['a NUL character', { column: 'try_next', text: 'Сборка\u0000' }],
    ])('answers 400 to %s and stores nothing', async (_name, body) => {
      const w = await world();
      await w.sprint();

      await w.add(w.vera.cookie, body).expect(400);

      await expect(w.storedCards()).resolves.toEqual([]);
    });

    it('takes a text of 500 characters and refuses one of 501', async () => {
      const w = await world();
      await w.sprint();

      await w.add(w.vera.cookie, w.card('я'.repeat(500))).expect(201);
      await w.add(w.vera.cookie, w.card('я'.repeat(501))).expect(400);

      await expect(w.storedCards()).resolves.toHaveLength(1);
    });

    it('keeps the line breaks and the markup and drops the spaces around the text', async () => {
      const w = await world();
      await w.sprint();

      const res = await w.add(w.vera.cookie, w.card('  Сборка:\n<b>40 минут</b>  ')).expect(201);

      expect(retroCardSchema.parse(res.body).text).toBe('Сборка:\n<b>40 минут</b>');
      const [stored] = await w.cardsOf(w.vera.cookie);
      expect(stored!.text).toBe('Сборка:\n<b>40 минут</b>');
    });

    it('lets an implicit Viewer read the cards with their authors but not add one', async () => {
      const w = await world();
      await w.sprint();
      await w.add(w.vera.cookie, w.card('Долгие сборки')).expect(201);

      const [seen] = await w.cardsOf(w.gleb.cookie);
      const refused = await w.add(w.gleb.cookie, w.card('Мало тестов')).expect(403);

      expect(seen).toMatchObject({ author: { name: 'Вера' }, canEdit: false, canDelete: false });
      expect(codeOf(refused.body)).toBe('FORBIDDEN_PROJECT_ROLE');
      await expect(w.storedCards()).resolves.toHaveLength(1);
    });
  });

  describe('PATCH .../retro/cards/:cardId', () => {
    it('changes the text of the own card and leaves its column and place', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');
      await w.added(w.anna.cookie, 'Мало тестов');

      const res = await w.edit(w.vera.cookie, cardId, 'Сборка идёт 40 минут').expect(200);

      expect(retroCardSchema.parse(res.body)).toMatchObject({
        id: cardId,
        column: 'went_wrong',
        text: 'Сборка идёт 40 минут',
        author: { name: 'Вера' },
      });
      const cards = await w.cardsOf(w.vera.cookie);
      expect(cards.map((card) => card.text)).toEqual(['Мало тестов', 'Сборка идёт 40 минут']);
    });

    it('does not let a Lead change the card of someone else', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');

      const res = await w.edit(w.anna.cookie, cardId, 'Другое').expect(403);

      expect(codeOf(res.body)).toBe('RETRO_CARD_NOT_AUTHOR');
      await expect(w.cardsOf(w.vera.cookie)).resolves.toMatchObject([{ text: 'Долгие сборки' }]);
    });

    it('answers 404 to a card of another sprint, an unknown id and an id that is not a UUID', async () => {
      const w = await world();
      await w.sprint('completed', 1);
      await w.sprint('completed', 2);
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');

      for (const [id, number] of [
        [cardId, 2],
        [newId(), 1],
        ['abc', 1],
      ] as const) {
        const res = await w.edit(w.vera.cookie, id, 'Другое', number).expect(404);
        expect(codeOf(res.body)).toBe('RETRO_CARD_NOT_FOUND');
      }
      await expect(w.cardsOf(w.vera.cookie)).resolves.toMatchObject([{ text: 'Долгие сборки' }]);
    });

    it.each([
      ['a NUL character', { text: 'Сборка\u0000' }],
      ['a text of spaces', { text: '  \n ' }],
      ['a text of 501 characters', { text: 'я'.repeat(501) }],
      ['a change of the column', { text: 'Другое', column: 'try_next' }],
    ])('answers 400 to %s and changes nothing', async (_name, body) => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');

      await kit.send('patch', w.cardUrl(cardId), w.vera.cookie).send(body).expect(400);

      await expect(w.cardsOf(w.vera.cookie)).resolves.toMatchObject([
        { text: 'Долгие сборки', column: 'went_wrong' },
      ]);
    });

    it('keeps the line breaks and the markup of a changed text', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');

      const res = await w.edit(w.vera.cookie, cardId, ' Сборка:\n<b>40 минут</b> ').expect(200);

      expect(retroCardSchema.parse(res.body).text).toBe('Сборка:\n<b>40 минут</b>');
    });
  });

  describe('DELETE .../retro/cards/:cardId', () => {
    it('removes the own card, and removing it again answers 404', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');

      await w.remove(w.vera.cookie, cardId).expect(204);

      await expect(w.cardsOf(w.vera.cookie)).resolves.toEqual([]);
      const again = await w.remove(w.vera.cookie, cardId).expect(404);
      expect(codeOf(again.body)).toBe('RETRO_CARD_NOT_FOUND');
    });

    it('lets a Lead remove the card of an author who left the organization', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');
      await kit
        .send(
          'delete',
          `/api/organizations/${w.org.id}/members/${w.veraMembershipId}`,
          w.anna.cookie,
        )
        .expect(204);

      await w.remove(w.anna.cookie, cardId).expect(204);

      await expect(w.cardsOf(w.anna.cookie)).resolves.toEqual([]);
    });

    it('lets an Owner who is not in the project remove the card of someone else', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');

      await w.remove(w.boris.cookie, cardId).expect(204);

      await expect(w.storedCards()).resolves.toEqual([]);
    });

    it('does not let a Member with the scrum role Scrum Master remove it', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');
      const dina = await w.projectMember('Дина', 'scrum_master');

      const res = await w.remove(dina.cookie, cardId).expect(403);

      expect(codeOf(res.body)).toBe('RETRO_CARD_NOT_AUTHOR');
      await expect(w.cardsOf(dina.cookie)).resolves.toHaveLength(1);
    });

    it('frees a place in a full retro', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Старая');
      const [first] = await w.storedCards();
      await kit.prisma.retroCard.createMany({
        data: Array.from({ length: 199 }, () => ({ ...first!, id: newId() })),
      });

      const refused = await w.add(w.vera.cookie, w.card('Долгие сборки')).expect(409);
      expect(codeOf(refused.body)).toBe('RETRO_CARD_LIMIT_REACHED');
      await w.remove(w.vera.cookie, cardId).expect(204);
      await w.add(w.vera.cookie, w.card('Долгие сборки')).expect(201);
    });
  });

  describe('what each user may do with a card', () => {
    it('tells the author, a Lead, another Member and a Viewer', async () => {
      const w = await world();
      await w.sprint();
      await w.added(w.vera.cookie, 'Долгие сборки');
      const dina = await w.projectMember('Дина', 'developer');

      for (const [reader, canEdit, canDelete] of [
        [w.vera, true, true],
        [w.anna, false, true],
        [dina, false, false],
        [w.gleb, false, false],
      ] as const) {
        await expect(w.cardsOf(reader.cookie)).resolves.toMatchObject([{ canEdit, canDelete }]);
      }
    });

    it('does not let an implicit Viewer add, edit or delete', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');

      for (const request of [
        w.add(w.gleb.cookie, w.card('Мало тестов')),
        w.edit(w.gleb.cookie, cardId, 'Другое'),
        w.remove(w.gleb.cookie, cardId),
      ]) {
        const res = await request.expect(403);
        expect(codeOf(res.body)).toBe('FORBIDDEN_PROJECT_ROLE');
      }
      await expect(w.cardsOf(w.vera.cookie)).resolves.toMatchObject([{ text: 'Долгие сборки' }]);
    });

    it('does not let an author who became a Viewer edit or delete the own card', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');
      await kit
        .send('patch', `${w.project}/members/${w.veraMembershipId}`, w.anna.cookie)
        .send({ role: 'viewer' })
        .expect(200);

      for (const request of [
        w.edit(w.vera.cookie, cardId, 'Другое'),
        w.remove(w.vera.cookie, cardId),
      ]) {
        const res = await request.expect(403);
        expect(codeOf(res.body)).toBe('FORBIDDEN_PROJECT_ROLE');
      }
      await expect(w.cardsOf(w.vera.cookie)).resolves.toMatchObject([
        { text: 'Долгие сборки', canEdit: false, canDelete: false },
      ]);
    });
  });

  describe('retro of another organization', () => {
    it('answers ORGANIZATION_NOT_FOUND on every route to a user outside the organization', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');
      const olga = await kit.signUp({ name: 'Ольга' });
      const before = await w.storedCards();

      for (const request of [
        w.read(olga.cookie),
        w.add(olga.cookie, w.card('Чужая')),
        w.edit(olga.cookie, cardId, 'Чужая'),
        w.remove(olga.cookie, cardId),
      ]) {
        const res = await request.expect(404);
        expect(codeOf(res.body)).toBe('ORGANIZATION_NOT_FOUND');
      }
      await expect(w.storedCards()).resolves.toEqual(before);
    });

    it('does not find a card of "Beta" under the address of "Acme"', async () => {
      const w = await world();
      await w.sprint();
      const beta = await kit.createOrganization(w.boris.cookie, 'Beta');
      const project = `/api/organizations/${beta.id}/projects/TKT`;
      await kit
        .send('post', `/api/organizations/${beta.id}/projects`, w.boris.cookie)
        .send({ name: 'Takt', key: 'TKT' })
        .expect(201);
      const sprint = await kit
        .send('post', `${project}/sprints`, w.boris.cookie)
        .send({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' })
        .expect(201);
      await kit.prisma.sprint.update({
        where: { id: (sprint.body as { id: string }).id },
        data: { status: 'completed' },
      });
      const res = await kit
        .send('post', `${project}/sprints/1/retro/cards`, w.boris.cookie)
        .send(w.card('Секрет'))
        .expect(201);
      const cardId = retroCardSchema.parse(res.body).id;

      for (const request of [
        w.edit(w.boris.cookie, cardId, 'Другое'),
        w.remove(w.boris.cookie, cardId),
      ]) {
        const refused = await request.expect(404);
        expect(codeOf(refused.body)).toBe('RETRO_CARD_NOT_FOUND');
      }
      await expect(
        kit.prisma.retroCard.findUniqueOrThrow({ where: { id: cardId } }),
      ).resolves.toMatchObject({ text: 'Секрет' });
    });
  });

  describe('authors of cards who are gone', () => {
    const readCardOfVera = async (
      leave: (w: Awaited<ReturnType<typeof world>>) => Promise<void>,
    ) => {
      const w = await world();
      await w.sprint();
      await w.add(w.vera.cookie, w.card('Долгие сборки')).expect(201);
      await leave(w);
      return w.cardsOf(w.anna.cookie);
    };

    it('keeps the card of a removed member and marks the author as a former one', async () => {
      const cards = await readCardOfVera(async (w) => {
        await kit
          .send(
            'delete',
            `/api/organizations/${w.org.id}/members/${w.veraMembershipId}`,
            w.anna.cookie,
          )
          .expect(204);
      });

      expect(cards).toMatchObject([
        { text: 'Долгие сборки', author: { name: 'Вера', formerMember: true } },
      ]);
    });

    it('keeps the card of a deleted account with an empty author', async () => {
      const cards = await readCardOfVera(async (w) => {
        await kit.send('delete', '/api/me', w.vera.cookie).send({ password: PASSWORD }).expect(204);
      });

      expect(cards).toMatchObject([{ text: 'Долгие сборки', author: null }]);
    });
  });

  describe('POST .../retro/cards at the same time', () => {
    /**
     * Sends two real requests. The first one is held inside its transaction, after it opened the
     * retro, until the second one waits for one of its locks. So the two always overlap.
     */
    const addAtTheSameTime = async (
      first: () => PromiseLike<Response>,
      second: () => PromiseLike<Response>,
    ) => {
      const hold = holdUntilBlocking(
        app.get(PrismaService),
        app.get(RetroRepository),
        'openForUpdate',
      );
      try {
        const firstResponse = Promise.resolve(first());
        await hold.reached;
        const responses = await Promise.all([firstResponse, second()]);
        return { responses, blockedOther: hold.blockedOther };
      } finally {
        hold.restore();
      }
    };

    it('keeps one retro with both cards when the two first cards come together', async () => {
      const w = await world();
      await w.sprint();

      const { responses, blockedOther } = await addAtTheSameTime(
        () => w.add(w.anna.cookie, w.card('Быстрые ревью', 'went_well')),
        () => w.add(w.vera.cookie, w.card('Долгие сборки')),
      );

      expect(responses.map((res) => res.status)).toEqual([201, 201]);
      expect(blockedOther).toBe(true);
      await expect(w.storedRetros()).resolves.toHaveLength(1);
      await expect(w.cardsOf(w.anna.cookie)).resolves.toHaveLength(2);
    });

    it('gives the last place to one of two cards that come together', async () => {
      const w = await world();
      await w.sprint();
      await w.add(w.anna.cookie, w.card('Первая')).expect(201);
      const [first] = await w.storedCards();
      await kit.prisma.retroCard.createMany({
        data: Array.from({ length: 198 }, () => ({ ...first!, id: newId() })),
      });

      const { responses, blockedOther } = await addAtTheSameTime(
        () => w.add(w.anna.cookie, w.card('Быстрые ревью')),
        () => w.add(w.vera.cookie, w.card('Долгие сборки')),
      );

      expect(responses.map((res) => res.status)).toEqual([201, 409]);
      expect(codeOf(responses[1]!.body)).toBe('RETRO_CARD_LIMIT_REACHED');
      expect(blockedOther).toBe(true);
      await expect(w.storedCards()).resolves.toHaveLength(200);
    });
  });

  describe('PATCH and DELETE of one card at the same time', () => {
    /**
     * Sends two real requests. The first one is held inside its transaction, right after it locked
     * the card, until the second one waits for that lock. So the two always overlap.
     */
    const changeAtTheSameTime = async (
      first: () => PromiseLike<Response>,
      second: () => PromiseLike<Response>,
    ) => {
      const hold = holdUntilBlocking(
        app.get(PrismaService),
        app.get(RetroRepository),
        'findCardForUpdate',
      );
      try {
        const firstResponse = Promise.resolve(first());
        await hold.reached;
        const responses = await Promise.all([firstResponse, second()]);
        return { responses, blockedOther: hold.blockedOther };
      } finally {
        hold.restore();
      }
    };

    const boardWithCardOfVera = async () => {
      const w = await world();
      await w.sprint();
      return { w, cardId: await w.added(w.vera.cookie, 'Долгие сборки') };
    };

    it('lets the removal wait for the edit that came first', async () => {
      const { w, cardId } = await boardWithCardOfVera();

      const { responses, blockedOther } = await changeAtTheSameTime(
        () => w.edit(w.vera.cookie, cardId, 'Другое'),
        () => w.remove(w.anna.cookie, cardId),
      );

      expect(responses.map((res) => res.status)).toEqual([200, 204]);
      expect(blockedOther).toBe(true);
      await expect(w.storedCards()).resolves.toEqual([]);
    });

    it('answers 404 to the edit that waited for the removal', async () => {
      const { w, cardId } = await boardWithCardOfVera();

      const { responses, blockedOther } = await changeAtTheSameTime(
        () => w.remove(w.anna.cookie, cardId),
        () => w.edit(w.vera.cookie, cardId, 'Другое'),
      );

      expect(responses.map((res) => res.status)).toEqual([204, 404]);
      expect(codeOf(responses[1]!.body)).toBe('RETRO_CARD_NOT_FOUND');
      expect(blockedOther).toBe(true);
      await expect(w.storedCards()).resolves.toEqual([]);
    });
  });

  describe('a card text that cannot be stored', () => {
    it('answers 400 for NUL in a new card and adds nothing', async () => {
      const w = await world();
      await w.sprint();

      await w.add(w.vera.cookie, w.card('а\u0000б')).expect(400);

      expect(await w.storedCards()).toEqual([]);
      await w.add(w.vera.cookie, w.card('аб')).expect(201);
    });

    it('answers 400 for NUL in the new text of a card and keeps the old one', async () => {
      const w = await world();
      await w.sprint();
      const cardId = await w.added(w.vera.cookie, 'Долгие сборки');

      await w.edit(w.vera.cookie, cardId, 'а\u0000б').expect(400);

      expect(await w.storedCards()).toMatchObject([{ text: 'Долгие сборки' }]);
      await w.edit(w.vera.cookie, cardId, 'аб').expect(200);
    });
  });
});
