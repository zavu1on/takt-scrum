import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ORIGIN, setCookies, signUpBody } from '../../../../test/auth-helpers.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { newId } from '../../../shared/domain/id.js';

export const uniqueSlug = () => `acme-${randomUUID().slice(0, 8)}`;

/** Helpers of the HTTP integration tests of the organizations context. */
export function organizationTestKit(app: INestApplication) {
  const prisma = app.get(PrismaService);

  const signUp = async (overrides: Record<string, unknown> = {}) => {
    const body = signUpBody(overrides);
    const res = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', ORIGIN)
      .send(body)
      .expect(200);
    return { cookie: setCookies(res), email: body.email as string };
  };

  /** Creates an organization through the API. */
  const createOrganization = async (cookie: string[], name = 'Acme') => {
    const res = await request(app.getHttpServer())
      .post('/api/organizations')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send({ name, slug: uniqueSlug() })
      .expect(201);
    return res.body as { id: string; slug: string };
  };

  /** Adds an active member straight to the database, because invitations come later. */
  const addMember = async (organizationId: string, email: string, role: 'admin' | 'member') => {
    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    await prisma.membership.create({
      data: { id: newId(), organizationId, userId: user.id, role, joinedAt: new Date() },
    });
  };

  /** @returns the id of the membership of the user with the email */
  const membershipIdOf = async (organizationId: string, email: string) => {
    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    const membership = await prisma.membership.findFirstOrThrow({
      where: { organizationId, userId: user.id },
    });
    return membership.id;
  };

  /** Marks the email of a signed up user as confirmed. */
  const verifyEmail = async (email: string) => {
    await prisma.user.updateMany({ where: { email }, data: { emailVerified: true } });
  };

  const send = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    url: string,
    cookie: string[],
  ) => request(app.getHttpServer())[method](url).set('Origin', ORIGIN).set('Cookie', cookie);

  return { prisma, signUp, createOrganization, addMember, membershipIdOf, verifyEmail, send };
}
