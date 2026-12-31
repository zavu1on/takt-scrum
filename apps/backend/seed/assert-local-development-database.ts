const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const PROTOCOLS = new Set(['postgres:', 'postgresql:']);
// The driver takes the host from these parameters instead of the address.
const HOST_PARAMETERS = ['host', 'hostaddr'];

/** The seed was asked to work with something else than a local development database. */
export class LocalDatabaseRequiredError extends Error {
  override readonly name = 'LocalDatabaseRequiredError';
}

/**
 * Must run before anything connects to the database. There is no way to skip it.
 * @throws LocalDatabaseRequiredError unless the environment is `development` and the database
 * is on this machine
 */
export function assertLocalDevelopmentDatabase(target: {
  nodeEnv: string;
  databaseUrl: string;
}): void {
  if (target.nodeEnv !== 'development') {
    refuse(`NODE_ENV is "${target.nodeEnv}"`);
  }
  // The address itself is never repeated in a message, because it holds the password.
  const url = URL.canParse(target.databaseUrl) ? new URL(target.databaseUrl) : null;
  if (url === null || !PROTOCOLS.has(url.protocol)) refuse('DATABASE_URL is not a PostgreSQL URL');
  if (!LOCAL_HOSTS.has(url.hostname)) refuse(`the database host is "${url.hostname}"`);
  const override = HOST_PARAMETERS.find((name) => url.searchParams.has(name));
  if (override !== undefined) refuse(`DATABASE_URL has the parameter "${override}"`);
}

function refuse(reason: string): never {
  throw new LocalDatabaseRequiredError(
    `The seed works only with the local development database: NODE_ENV=development and a database on localhost, 127.0.0.1 or ::1. It refused because ${reason}.`,
  );
}
