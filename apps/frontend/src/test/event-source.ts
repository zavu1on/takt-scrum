import { act } from '@testing-library/react';
import type { ProjectUpdate } from '@takt/contracts';

/**
 * Stands in for `EventSource`, which jsdom does not have. It connects to nothing: a test opens the
 * connection, sends a message and breaks it itself.
 */
export class FakeEventSource {
  static instances: FakeEventSource[] = [];

  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  closed = false;

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }

  close() {
    this.closed = true;
  }

  open() {
    this.deliver(() => this.onopen?.(new Event('open')));
  }

  /** A message of the server. A string is sent as it is, anything else as JSON. */
  send(data: ProjectUpdate | string) {
    const text = typeof data === 'string' ? data : JSON.stringify(data);
    this.deliver(() => this.onmessage?.(new MessageEvent('message', { data: text })));
  }

  fail() {
    this.deliver(() => this.onerror?.(new Event('error')));
  }

  private deliver(event: () => void) {
    // A closed connection of a browser is silent, so a test that talks to one is wrong.
    if (this.closed) throw new Error(`the connection to ${this.url} is closed`);
    act(event);
  }
}

/** The connections that nobody has closed. */
export const liveEventSources = () => FakeEventSource.instances.filter((source) => !source.closed);
