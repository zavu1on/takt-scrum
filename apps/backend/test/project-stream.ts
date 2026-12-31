import type { INestApplication } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';

/** The base address of the app on a real port: supertest cannot read a response that never ends. */
export async function listeningUrl(app: INestApplication): Promise<string> {
  const server = app.getHttpServer();
  // A test harness may already listen for every test app.
  if (!server.listening) await app.listen(0, '127.0.0.1');
  const address = server.address() as { port: number };
  return `http://127.0.0.1:${address.port}`;
}

/** An open event stream that keeps what it receives until the test asks for it. */
export class ProjectStream {
  private readonly messages: string[] = [];

  private readonly waiting: (() => void)[] = [];

  private isEnded = false;

  private constructor(private readonly abort: AbortController) {}

  /** @param cookie the `Set-Cookie` values of the sign-up response */
  static async open(url: string, cookie: string[]): Promise<ProjectStream> {
    const abort = new AbortController();
    const response = await fetch(url, {
      headers: { cookie: cookie.map((value) => value.split(';')[0]).join('; ') },
      signal: abort.signal,
    });
    if (response.status !== 200) throw new Error(`The stream answered ${response.status}`);
    const stream = new ProjectStream(abort);
    void stream.read(response.body!);
    return stream;
  }

  /**
   * @returns the raw data of the next message, or `null` when the stream has ended
   * @throws when neither happens in time
   */
  async next(timeoutMs = 1000): Promise<string | null> {
    const deadline = Date.now() + timeoutMs;
    while (this.messages.length === 0 && !this.isEnded) {
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`No message and no end of the stream in ${timeoutMs} ms`);
      const timer = new AbortController();
      await Promise.race([
        new Promise<void>((resolve) => this.waiting.push(resolve)),
        delay(left, undefined, { signal: timer.signal }),
      ]);
      timer.abort();
    }
    return this.messages.shift() ?? null;
  }

  close(): void {
    this.abort.abort();
  }

  private async read(body: ReadableStream<Uint8Array>): Promise<void> {
    let buffer = '';
    const decoder = new TextDecoder();
    try {
      for await (const chunk of body) {
        buffer += decoder.decode(chunk, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop()!;
        for (const block of blocks) this.receive(block);
      }
    } catch {
      // The test closed the stream, or the connection broke: both end it.
    }
    this.isEnded = true;
    this.wake();
  }

  private receive(block: string): void {
    const data = block
      .split('\n')
      .filter((line) => line.startsWith('data: '))
      .map((line) => line.slice('data: '.length));
    // A block without data is a comment that keeps the connection open.
    if (data.length === 0) return;
    this.messages.push(data.join('\n'));
    this.wake();
  }

  private wake(): void {
    for (const resolve of this.waiting.splice(0)) resolve();
  }
}
