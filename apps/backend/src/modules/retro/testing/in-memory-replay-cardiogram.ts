import {
  ReplayCardiogram,
  type ReplayCardiogramDay,
  type ReplayCardiogramRequest,
} from '../application/ports/replay-cardiogram.js';

type Graph = { days: readonly ReplayCardiogramDay[] };

/** Fake of the Pulse graphs. A sprint without a set graph has none. */
export class InMemoryReplayCardiogram extends ReplayCardiogram {
  readonly requests: ReplayCardiogramRequest[] = [];
  private readonly graphs = new Map<string, Graph>();

  set(sprintId: string, graph: Graph): void {
    this.graphs.set(sprintId, graph);
  }

  ofCompleted(request: ReplayCardiogramRequest): Promise<Graph | null> {
    this.requests.push(request);
    return Promise.resolve(this.graphs.get(request.sprintId) ?? null);
  }
}
