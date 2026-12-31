import { http, HttpResponse, type JsonBodyType } from 'msw';
import { server } from './server';

/**
 * Holds back every read of an address until the test lets it go. The answer carries the data of
 * the moment the read started, as the server would.
 * @returns `answer` and `fail` end the oldest read that still waits.
 */
export function holdReads(url: string, served: { reads: number }, body: () => JsonBodyType) {
  const waiting: ((ok: boolean) => void)[] = [];
  server.use(
    http.get(url, async () => {
      served.reads += 1;
      const data = body();
      const ok = await new Promise<boolean>((resolve) => waiting.push(resolve));
      return ok ? HttpResponse.json(data) : new HttpResponse(null, { status: 500 });
    }),
  );
  const end = (ok: boolean) => {
    const read = waiting.shift();
    if (!read) throw new Error(`no read of ${url} is waiting`);
    read(ok);
  };
  return { answer: () => end(true), fail: () => end(false) };
}
