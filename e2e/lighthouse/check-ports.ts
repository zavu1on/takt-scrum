// Runs before the build of `pnpm lighthouse`: the measurement must not run next to a dev server.
// Playwright alone probes [::1], so it does not see a server that listens on IPv4 only, like Vite.
import { createServer } from 'node:net';

const APP_PORTS = [3000, 5000];
// A bind is tried instead of a connection: in WSL a connection to a free port can hang.
const HOSTS = ['0.0.0.0', '::'];

function isBusy(port: number, host: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') resolve(true);
      // A machine without IPv6 cannot have a server there.
      else if (error.code === 'EAFNOSUPPORT') resolve(false);
      else reject(error);
    });
    server.listen({ port, host }, () => server.close(() => resolve(false)));
  });
}

const busy: string[] = [];
for (const port of APP_PORTS) {
  for (const host of HOSTS) {
    if (await isBusy(port, host)) {
      busy.push(`http://localhost:${port}`);
      break;
    }
  }
}

if (busy.length > 0) {
  console.error(
    `Lighthouse is not measured: ${busy.join(' and ')} is already in use. Stop the dev server and run the command again.`,
  );
  process.exitCode = 1;
}
