import { setTimeout as delay } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../../../../test/create-test-app.js';
import { organizationTestKit } from '../../../../test/organization-test-helpers.js';
import { listeningUrl, ProjectStream } from '../../../../test/project-stream.js';

describe('shutdown with an open project stream (integration)', () => {
  it('ends the stream and stops the app within two seconds', async () => {
    const app = await createTestApp();
    const kit = organizationTestKit(app);
    const baseUrl = await listeningUrl(app);
    const anna = await kit.signUp({ name: 'Анна' });
    const org = await kit.createOrganization(anna.cookie);
    await kit
      .send('post', `/api/organizations/${org.id}/projects`, anna.cookie)
      .send({ name: 'Takt', key: 'TKT' })
      .expect(201);
    const stream = await ProjectStream.open(
      `${baseUrl}/api/organizations/${org.id}/projects/TKT/updates`,
      anna.cookie,
    );
    const timer = new AbortController();

    const closed = app.close().then(() => 'stopped');
    const outcome = await Promise.race([
      closed,
      delay(2000, 'still running', { signal: timer.signal }),
    ]);
    timer.abort();
    // Lets a hanging app finish, so a failure does not leave it behind.
    if (outcome !== 'stopped') stream.close();
    await closed;

    expect(outcome).toBe('stopped');
    expect(await stream.next()).toBeNull();
  });
});
