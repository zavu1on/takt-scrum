import { connect } from 'node:net';

const POSTGRES_PORT = 5440;

export default async function globalSetup() {
  await new Promise<void>((resolve, reject) => {
    const socket = connect({ host: 'localhost', port: POSTGRES_PORT, timeout: 3000 });
    const fail = () => {
      socket.destroy();
      reject(
        new Error(
          `PostgreSQL is not reachable on localhost:${POSTGRES_PORT}. Run \`pnpm infra:up\` first.`,
        ),
      );
    };
    socket.once('connect', () => {
      socket.end();
      resolve();
    });
    socket.once('error', fail);
    socket.once('timeout', fail);
  });
}
