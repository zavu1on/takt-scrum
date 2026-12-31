import { Injectable } from '@nestjs/common';
import { type ProjectChangeKinds, ProjectChanges } from '../ports/project-changes.js';
import { type StreamViewer, ViewerAccess } from '../ports/viewer-access.js';

/** Where the messages of one open stream go. */
export interface ProjectUpdateSink {
  send(kind: ProjectChangeKinds): void;
  /** Writes something that the client ignores, so that the connection stays open. */
  keepAlive(): void;
  close(): void;
}

export interface WatchProjectCommand {
  viewer: StreamViewer;
  sink: ProjectUpdateSink;
}

/** Runs one open stream of a project. */
@Injectable()
export class WatchProjectUseCase {
  static readonly ACCESS_CHECK_INTERVAL_MS = 30_000;

  constructor(
    private readonly changes: ProjectChanges,
    private readonly access: ViewerAccess,
  ) {}

  /**
   * Subscribes before it returns, so no change is lost once the client learns that the stream is
   * open. Every message and, every `ACCESS_CHECK_INTERVAL_MS`, the quiet stream itself get a new
   * access check. A refused or failed check closes the stream.
   * @returns a function that ends the watch
   */
  execute({ viewer, sink }: WatchProjectCommand): () => void {
    // Signals that arrive during a check wait here and share the next one.
    const pending = new Set<ProjectChangeKinds>();
    let timerDue = false;
    let checking = false;
    let stopped = false;

    const check = async () => {
      if (checking) return;
      checking = true;
      while (!stopped && (pending.size > 0 || timerDue)) {
        const kinds = [...pending];
        pending.clear();
        timerDue = false;
        // An error of the check must not leave the stream open for a reader who was not checked.
        const allowed = await this.access.canView(viewer).catch(() => false);
        if (stopped) break;
        if (!allowed) {
          stop();
          sink.close();
        } else if (kinds.length === 0) {
          sink.keepAlive();
        } else {
          for (const kind of kinds) sink.send(kind);
        }
      }
      checking = false;
    };

    const timer = setInterval(() => {
      timerDue = true;
      void check();
    }, WatchProjectUseCase.ACCESS_CHECK_INTERVAL_MS);
    let unsubscribe = () => {};
    const stop = () => {
      stopped = true;
      clearInterval(timer);
      unsubscribe();
    };
    unsubscribe = this.changes.subscribe(viewer.projectId, {
      changed: (kind) => {
        pending.add(kind);
        void check();
      },
      // May run inside `subscribe`, when the app is already shutting down.
      ended: () => {
        stop();
        sink.close();
      },
    });
    return stop;
  }
}
