import { hash } from '@node-rs/argon2';
import type { INestApplicationContext } from '@nestjs/common';
import { ARGON2_OPTIONS } from '../src/auth/argon2-options.js';
import { OrganizationRepository } from '../src/modules/organizations/application/ports/organization.repository.js';
import { Organization } from '../src/modules/organizations/domain/organization.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { WorkingCalendar } from '../src/shared/domain/working-calendar.js';
import { WorkingDays } from '../src/shared/domain/working-days.js';
import { newId } from '../src/shared/domain/id.js';
import { DemoConflictError } from './demo-conflict.error.js';
import { DemoDays } from './demo-days.js';
import { DEMO_ORGANIZATION, DEMO_OWNER, DEMO_PASSWORD, DEMO_USERS } from './demo-identity.js';
import { HISTORY_START, playStory } from './play-story.js';
import { DEMO_STORY, type DemoStory } from './stories/demo-story.js';

/**
 * Puts the demo organization with its people and the story into the database. A previous demo
 * organization is replaced. An interrupted run is repaired by the next one.
 * It does not check where the database is: the command does that before it connects.
 * @param now the moment of the run, the story is counted from it
 */
export async function loadDemo(
  app: INestApplicationContext,
  now: Date,
  story: DemoStory = DEMO_STORY,
): Promise<void> {
  await replacePreviousDemo(app.get(PrismaService));
  const calendar = new WorkingCalendar(DEMO_ORGANIZATION.timezone, WorkingDays.default());
  // The moment of the run is read once, so a midnight during the load changes nothing.
  const days = DemoDays.of(now, calendar);
  const members = await foundOrganization(app, days.moment(HISTORY_START, '08:00'), now);
  await playStory(app, story, days, members);
}

/**
 * Removes the previous demo organization and brings the demo users back to their described state.
 * The user rows are never deleted: data of other organizations may refer to them. Their sessions
 * stay, so a signed in reader goes on working.
 */
async function replacePreviousDemo(prisma: PrismaService): Promise<void> {
  const passwordHash = await hash(DEMO_PASSWORD, ARGON2_OPTIONS);
  await prisma.$transaction(
    async (tx) => {
      // Before any change and in the same transaction, so a refusal leaves the database as it was.
      await assertNothingForeignIsInTheWay(tx);

      // Projects go first: their rows refer to memberships of the organization.
      await tx.project.deleteMany({ where: { organizationId: DEMO_ORGANIZATION.id } });
      await tx.organization.deleteMany({ where: { id: DEMO_ORGANIZATION.id } });

      // Demo users may hold the emails of each other. Emails are unique, so free them all first.
      for (const user of DEMO_USERS) {
        await tx.user.updateMany({
          where: { id: user.id },
          data: { email: `${user.id}@reset.invalid` },
        });
      }

      for (const user of DEMO_USERS) {
        const profile = {
          name: user.name,
          email: user.email,
          emailVerified: true,
          locale: 'ru',
          theme: 'system',
          timezone: DEMO_ORGANIZATION.timezone,
          deletedAt: null,
        };
        await tx.user.upsert({
          where: { id: user.id },
          create: { id: user.id, ...profile },
          update: profile,
        });
        const password = { accountId: user.id, password: passwordHash };
        const { count } = await tx.account.updateMany({
          where: { userId: user.id, providerId: 'credential' },
          data: password,
        });
        if (count === 0) {
          await tx.account.create({
            data: { id: newId(), userId: user.id, providerId: 'credential', ...password },
          });
        }
      }
    },
    // The default of five seconds is short for a busy machine.
    { timeout: 30_000 },
  );
}

/** @throws DemoConflictError when a row that the seed did not create holds the address or an email */
async function assertNothingForeignIsInTheWay(tx: Prisma.TransactionClient): Promise<void> {
  const organization = await tx.organization.findFirst({
    where: { slug: DEMO_ORGANIZATION.slug, id: { not: DEMO_ORGANIZATION.id } },
  });
  if (organization !== null) {
    throw new DemoConflictError(
      `The address "${DEMO_ORGANIZATION.slug}" belongs to an organization that the seed did not create. Nothing was changed. Change the address of that organization and run the command again.`,
    );
  }

  const taken = await tx.user.findFirst({
    where: {
      email: { in: DEMO_USERS.map((user) => user.email) },
      id: { notIn: DEMO_USERS.map((user) => user.id) },
    },
  });
  if (taken !== null) {
    throw new DemoConflictError(
      `The email ${taken.email} belongs to an account that the seed did not create. Nothing was changed. Change the email of that account and run the command again.`,
    );
  }
}

/**
 * @param visitedAt the last visit of every demo membership. The app opens the organization with the
 * latest visit, so sign-in leads to the demo and not to another organization of the user.
 * @returns the membership ids of the demo users by user id
 */
async function foundOrganization(
  app: INestApplicationContext,
  foundedAt: Date,
  visitedAt: Date,
): Promise<Map<string, string>> {
  const organization = Organization.found(
    { ...DEMO_ORGANIZATION, ownerId: DEMO_OWNER.id, ownerMembershipId: newId() },
    foundedAt,
  );
  const members = new Map(
    DEMO_USERS.map((user) => [
      user.id,
      organization.admit(user.id, newId(), user.organizationRole, foundedAt).id,
    ]),
  );
  for (const member of organization.memberships) organization.recordVisit(member, visitedAt);
  await app.get(OrganizationRepository, { strict: false }).save(organization);
  return members;
}
