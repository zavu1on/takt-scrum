import { ServerClock } from '../src/clock/server-clock.js';
import { AppConfig } from '../src/config/app-config.service.js';
import { assertLocalDevelopmentDatabase } from './assert-local-development-database.js';
import { DEMO_OWNER, DEMO_PASSWORD } from './demo-identity.js';
import { explainFailure } from './explain-failure.js';
import { loadDemo } from './load-demo.js';

try {
  // Imported late: the env is checked while the module loads, and that error must be explained too.
  const { createSeedContext } = await import('./create-seed-context.js');
  const app = await createSeedContext();
  const config = app.get(AppConfig);
  // Before `init()`, so a refused database is never connected to.
  assertLocalDevelopmentDatabase(config);
  await app.init();
  await loadDemo(app, app.get(ServerClock).now());
  process.stdout.write(
    [
      'The demo is loaded.',
      `Address:  ${config.betterAuthUrl}`,
      `Email:    ${DEMO_OWNER.email}`,
      `Password: ${DEMO_PASSWORD}`,
      '',
    ].join('\n'),
  );
  await app.close();
} catch (error) {
  // Leaves at once: closing a pool that waits for a silent port takes minutes.
  process.stderr.write(`${explainFailure(error)}\n`, () => process.exit(1));
}
