import { type StreamViewer, ViewerAccess } from '../application/ports/viewer-access.js';

/** Answers as the test tells it to, at once or only when the test lets a check end. */
export class FakeViewerAccess extends ViewerAccess {
  allowed = true;

  /** The error that the next checks fail with. */
  failure: Error | null = null;

  /** While `true`, a check stays open until `release` is called. */
  holding = false;

  checks = 0;

  private readonly held: (() => void)[] = [];

  override async canView(_viewer: StreamViewer): Promise<boolean> {
    this.checks += 1;
    if (this.holding) await new Promise<void>((resolve) => this.held.push(resolve));
    if (this.failure !== null) throw this.failure;
    return this.allowed;
  }

  /** Ends the checks that are open now. */
  release(): void {
    for (const resolve of this.held.splice(0)) resolve();
  }
}
