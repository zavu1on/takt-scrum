import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';
import { PrismaIssueSearchQuery } from './prisma-issue-search.query.js';

describe('PrismaIssueSearchQuery', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let query: PrismaIssueSearchQuery;
  let userId: string;

  const anOrganization = async () => {
    const id = newId();
    await prisma.organization.create({
      data: {
        id,
        name: 'Acme',
        slug: `acme-${id.slice(-12)}`,
        timezone: 'UTC',
        workingDays: 31,
      },
    });
    return id;
  };
  const aProject = async (organizationId: string, key: string, name = key) => {
    const id = newId();
    await prisma.project.create({
      data: { id, organizationId, name, key, defaultSprintDays: 14 },
    });
    return { organizationId, projectId: id };
  };
  const anIssue = (
    project: { organizationId: string; projectId: string },
    fields: { number: number; title: string; updatedAt?: Date; deletedAt?: Date },
  ) =>
    prisma.issue.create({
      data: {
        id: newId(),
        organizationId: project.organizationId,
        projectId: project.projectId,
        number: fields.number,
        type: 'task',
        title: fields.title,
        status: 'backlog',
        priority: 'medium',
        reporterId: userId,
        backlogRank: `r${fields.number}${newId()}`,
        statusChangedAt: new Date(),
        updatedAt: fields.updatedAt,
        deletedAt: fields.deletedAt,
      },
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    query = new PrismaIssueSearchQuery(prisma);
    userId = newId();
    await prisma.user.create({
      data: {
        id: userId,
        name: 'anna',
        email: `anna-${userId}@example.com`,
        emailVerified: true,
        timezone: 'UTC',
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('finds issues of two projects by a word of the title, ignoring case', async () => {
    const org = await anOrganization();
    const web = await aProject(org, 'WEB', 'Сайт');
    const tkt = await aProject(org, 'TKT', 'Тикеты');
    await anIssue(web, { number: 1, title: 'Исправить ВХОД через Google' });
    await anIssue(tkt, { number: 1, title: 'Вход по ссылке' });
    await anIssue(tkt, { number: 2, title: 'Настроить CI' });

    const hits = await query.search(org, 'вход', 20);

    expect(hits.map((hit) => [hit.projectKey, hit.projectName, hit.number]).sort()).toEqual([
      ['TKT', 'Тикеты', 1],
      ['WEB', 'Сайт', 1],
    ]);
    expect(hits[0]).toMatchObject({ type: 'task' });
  });

  it('finds issues by a part of the key', async () => {
    const org = await anOrganization();
    const tkt = await aProject(org, 'TKT');
    for (const number of [1, 2, 10, 11, 12])
      await anIssue(tkt, { number, title: `Задача ${number}` });

    const hits = await query.search(org, 'tkt-1', 20);

    expect(hits.map((hit) => hit.number).sort((a, b) => a - b)).toEqual([1, 10, 11, 12]);
  });

  it('treats % and _ in the text as ordinary characters', async () => {
    const org = await anOrganization();
    const tkt = await aProject(org, 'TKT');
    await anIssue(tkt, { number: 1, title: 'Скидка 50% для команды' });
    await anIssue(tkt, { number: 2, title: 'Скидка 500 рублей' });
    await anIssue(tkt, { number: 3, title: 'snake_case имена' });
    await anIssue(tkt, { number: 4, title: 'snakeXcase имена' });

    expect((await query.search(org, '50%', 20)).map((hit) => hit.title)).toEqual([
      'Скидка 50% для команды',
    ]);
    expect((await query.search(org, 'snake_case', 20)).map((hit) => hit.title)).toEqual([
      'snake_case имена',
    ]);
  });

  it('does not find a deleted issue', async () => {
    const org = await anOrganization();
    const tkt = await aProject(org, 'TKT');
    await anIssue(tkt, { number: 1, title: 'Старый вход', deletedAt: new Date() });

    expect(await query.search(org, 'вход', 20)).toEqual([]);
  });

  it('does not find an issue of another organization', async () => {
    const acme = await anOrganization();
    const beta = await anOrganization();
    await anIssue(await aProject(beta, 'BET'), { number: 1, title: 'Чужой вход' });

    expect(await query.search(acme, 'вход', 20)).toEqual([]);
  });

  it('puts the exact key first even when other matches were changed more recently', async () => {
    const org = await anOrganization();
    const web = await aProject(org, 'WEB');
    await anIssue(web, { number: 1, title: 'Первая', updatedAt: new Date('2026-01-01') });
    await anIssue(web, { number: 10, title: 'Десятая', updatedAt: new Date('2026-03-01') });
    await anIssue(web, { number: 11, title: 'Одиннадцатая', updatedAt: new Date('2026-02-01') });

    const hits = await query.search(org, 'web-1', 20);

    expect(hits.map((hit) => hit.number)).toEqual([1, 10, 11]);
  });

  it('puts the recently changed issue higher', async () => {
    const org = await anOrganization();
    const web = await aProject(org, 'WEB');
    await anIssue(web, { number: 1, title: 'Вход старый', updatedAt: new Date('2026-01-01') });
    await anIssue(web, { number: 2, title: 'Вход новый', updatedAt: new Date('2026-03-01') });
    await anIssue(web, { number: 3, title: 'Вход средний', updatedAt: new Date('2026-02-01') });

    const hits = await query.search(org, 'вход', 20);

    expect(hits.map((hit) => hit.number)).toEqual([2, 3, 1]);
  });

  it('returns at most the limit when there are more matches', async () => {
    const org = await anOrganization();
    const web = await aProject(org, 'WEB');
    for (let number = 1; number <= 25; number += 1) {
      await anIssue(web, { number, title: `Вход ${number}` });
    }

    expect(await query.search(org, 'вход', 20)).toHaveLength(20);
  });
});
