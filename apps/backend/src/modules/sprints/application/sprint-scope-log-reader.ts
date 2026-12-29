import { Injectable } from '@nestjs/common';
import type { SprintScopeChange } from '../domain/sprint-scope-change.js';
import { SprintScopeRepository } from './ports/sprint-scope.repository.js';
import { type SprintUser, SprintUserDirectory } from './ports/sprint-user-directory.js';
import { type SprintIssueRef, SprintIssuesGateway } from './sprint-issues-gateway.js';

/** One entry of the scope log with its issue and its author. */
export interface SprintScopeLogEntry {
  change: SprintScopeChange;
  issue: SprintIssueRef;
  /** Null when the account of the author is deleted. */
  actor: SprintUser | null;
}

/** Reads the scope log of a sprint with the issues and the authors that it names. */
@Injectable()
export class SprintScopeLogReader {
  constructor(
    private readonly scope: SprintScopeRepository,
    private readonly issues: SprintIssuesGateway,
    private readonly users: SprintUserDirectory,
  ) {}

  /** @returns the entries from the newest to the oldest */
  async read(projectId: string, sprintId: string): Promise<SprintScopeLogEntry[]> {
    const changes = await this.scope.listChanges(sprintId);
    const [refs, users] = await Promise.all([
      this.issues.issueRefs(projectId, [...new Set(changes.map((c) => c.issueId))]),
      this.users.findByIds([...new Set(changes.map((c) => c.actorId))]),
    ]);
    const issues = new Map(refs.map((ref) => [ref.id, ref]));
    const actors = new Map(users.map((user) => [user.userId, user]));
    return changes.map((change) => ({
      change,
      // The database keeps the issue of an entry: issues are only soft deleted.
      issue: issues.get(change.issueId)!,
      actor: actors.get(change.actorId) ?? null,
    }));
  }
}
