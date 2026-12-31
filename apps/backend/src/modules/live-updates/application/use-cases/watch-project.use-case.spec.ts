import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryProjectChanges } from '../../infrastructure/in-memory-project-changes.js';
import { FakeViewerAccess } from '../../testing/fake-viewer-access.js';
import { ProjectChangeKinds } from '../ports/project-changes.js';
import { WatchProjectUseCase } from './watch-project.use-case.js';

const viewer = {
  headers: new Headers(),
  organizationId: 'org-1',
  projectId: 'project-tkt',
  projectKey: 'TKT',
};

/** One open stream of `TKT` that records what reaches the client. */
function setUp() {
  const changes = new InMemoryProjectChanges();
  const access = new FakeViewerAccess();
  const received: string[] = [];
  const stop = new WatchProjectUseCase(changes, access).execute({
    viewer,
    sink: {
      send: (kind) => received.push(kind),
      keepAlive: () => received.push('keep-alive'),
      close: () => received.push('closed'),
    },
  });
  /** Announces a change and lets the access checks that it starts end. */
  const announce = async (kind: ProjectChangeKinds = ProjectChangeKinds.Board) => {
    changes.announce({ projectId: viewer.projectId, kind });
    await vi.advanceTimersByTimeAsync(0);
  };
  return { changes, access, received, stop, announce };
}

describe('WatchProjectUseCase', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends a change after it checks the access again', async () => {
    const { access, received, announce } = setUp();

    await announce();
    await announce(ProjectChangeKinds.Retro);

    expect(received).toEqual(['board', 'retro']);
    expect(access.checks).toBe(2);
  });

  it('closes the stream without the message when the access is gone', async () => {
    const { access, received, announce } = setUp();
    access.allowed = false;

    await announce();
    access.allowed = true;
    await announce();

    expect(received).toEqual(['closed']);
  });

  it('checks the access every 30 seconds and keeps a quiet stream open', async () => {
    const { access, received } = setUp();

    await vi.advanceTimersByTimeAsync(29_999);
    expect(access.checks).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(received).toEqual(['keep-alive']);
    await vi.advanceTimersByTimeAsync(30_000);

    expect(received).toEqual(['keep-alive', 'keep-alive']);
  });

  it('closes a quiet stream within 30 seconds after the access is gone', async () => {
    const { access, received } = setUp();
    await vi.advanceTimersByTimeAsync(10_000);
    access.allowed = false;

    await vi.advanceTimersByTimeAsync(20_000);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(received).toEqual(['closed']);
    expect(access.checks).toBe(1);
  });

  it('closes the stream without the message when the access check fails', async () => {
    const { access, received, announce } = setUp();
    access.failure = new Error('no database');

    await announce();

    expect(received).toEqual(['closed']);
  });

  it('merges the signals that arrive during a check and checks them again', async () => {
    const { access, received, announce } = setUp();
    access.holding = true;
    await announce();
    await announce(ProjectChangeKinds.Retro);
    await announce();
    await announce();
    await announce(ProjectChangeKinds.Retro);
    expect(access.checks).toBe(1);

    access.holding = false;
    access.release();
    await vi.advanceTimersByTimeAsync(0);

    expect(received).toEqual(['board', 'retro', 'board']);
    expect(access.checks).toBe(2);
  });

  it('does not send the merged signals when the second check is refused', async () => {
    const { access, received, announce } = setUp();
    access.holding = true;
    await announce();
    await announce(ProjectChangeKinds.Retro);
    access.release();
    await vi.advanceTimersByTimeAsync(0);
    access.allowed = false;

    access.release();
    await vi.advanceTimersByTimeAsync(0);

    expect(received).toEqual(['board', 'closed']);
  });

  it('sends nothing and checks no more when the client leaves during a check', async () => {
    const { access, received, stop, announce } = setUp();
    access.holding = true;
    await announce();
    await announce();

    stop();
    access.release();
    await vi.advanceTimersByTimeAsync(60_000);
    await announce();

    expect(received).toEqual([]);
    expect(access.checks).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends the streams at shutdown, and a later one at once', async () => {
    const { changes, access, received } = setUp();

    changes.onModuleDestroy();
    const later: string[] = [];
    new WatchProjectUseCase(changes, access).execute({
      viewer,
      sink: {
        send: (kind) => later.push(kind),
        keepAlive: () => later.push('keep-alive'),
        close: () => later.push('closed'),
      },
    });
    await vi.advanceTimersByTimeAsync(60_000);

    expect(received).toEqual(['closed']);
    expect(later).toEqual(['closed']);
    expect(vi.getTimerCount()).toBe(0);
  });
});
