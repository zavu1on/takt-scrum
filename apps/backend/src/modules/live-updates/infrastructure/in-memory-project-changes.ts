import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  type ProjectChange,
  ProjectChanges,
  type ProjectSubscriber,
} from '../application/ports/project-changes.js';

/** Keeps the subscribers in the memory of the process, so it serves one backend process. */
@Injectable()
export class InMemoryProjectChanges extends ProjectChanges implements OnModuleDestroy {
  private readonly logger = new Logger(InMemoryProjectChanges.name);

  private readonly subscribers = new Map<string, Set<ProjectSubscriber>>();

  private hasEnded = false;

  override announce({ projectId, kind }: ProjectChange): void {
    for (const subscriber of this.subscribers.get(projectId) ?? []) {
      try {
        subscriber.changed(kind);
      } catch (error) {
        this.logger.error(
          `A subscriber of the project ${projectId} failed`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  override subscribe(projectId: string, subscriber: ProjectSubscriber): () => void {
    if (this.hasEnded) {
      subscriber.ended();
      return () => {};
    }
    const ofProject = this.subscribers.get(projectId) ?? new Set();
    this.subscribers.set(projectId, ofProject.add(subscriber));
    return () => {
      ofProject.delete(subscriber);
      if (ofProject.size === 0 && this.subscribers.get(projectId) === ofProject) {
        this.subscribers.delete(projectId);
      }
    };
  }

  override endAll(): void {
    this.hasEnded = true;
    const open = [...this.subscribers.values()].flatMap((ofProject) => [...ofProject]);
    this.subscribers.clear();
    for (const subscriber of open) subscriber.ended();
  }

  /** Nest runs this before it waits for the HTTP server, which would wait for an open stream. */
  onModuleDestroy(): void {
    this.endAll();
  }
}
