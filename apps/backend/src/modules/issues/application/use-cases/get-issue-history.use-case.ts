import { Injectable } from '@nestjs/common';
import { IssueFields } from '../../domain/issue-change.js';
import {
  IssueEventValueChange,
  IssueUpdatedEvent,
  type IssueEvent,
} from '../../domain/issue-event.js';
import { IssueRef } from '../../domain/issue-ref.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { IssueHistoryQuery } from '../ports/issue-history.query.js';
import { IssueParticipants } from '../ports/issue-participants.js';
import { IssueUserDirectory, type IssueUser } from '../ports/issue-user-directory.js';
import { IssueRepository } from '../ports/issue.repository.js';
import type { CommentAuthor } from './comment-cards.js';

export interface GetIssueHistoryCommand {
  organizationId: string;
  projectId: string;
  projectKey: string;
  /** The segment of the address: a UUID or a key like `TKT-1`. */
  ref: string;
}

/** An event with its author and the users of its assignee change. */
export interface IssueHistoryCard {
  event: IssueEvent;
  /** `null` when the author deleted the account. */
  actor: CommentAuthor | null;
  /** The users named in the event as assignees; a deleted user is not in the map. */
  assignees: ReadonlyMap<string, IssueUser>;
}

/** Lists the history of an issue from the oldest event to the newest. */
@Injectable()
export class GetIssueHistoryUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly history: IssueHistoryQuery,
    private readonly users: IssueUserDirectory,
    private readonly participants: IssueParticipants,
  ) {}

  /** @throws IssueNotFoundError when the address is not a UUID or a key of this project, or the project has no such issue */
  async execute(command: GetIssueHistoryCommand): Promise<IssueHistoryCard[]> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    const issueId = await this.issues.findIdByRef(command.projectId, ref);
    if (issueId === null) throw new IssueNotFoundError('The issue is not found in the project');
    const events = await this.history.listByIssue(issueId);
    if (events.length === 0) return [];

    const actorIds = [...new Set(events.map((event) => event.actorId))];
    const assigneeIds = [...new Set(events.flatMap(assigneeIdsOf))];
    const [found, active] = await Promise.all([
      this.users.findByIds([...new Set([...actorIds, ...assigneeIds])]),
      this.participants.activeMembersAmong(command.organizationId, actorIds),
    ]);
    const byId = new Map(found.map((user) => [user.userId, user]));
    const activeIds = new Set(active);
    return events.map((event) => {
      const author = byId.get(event.actorId);
      const assignees = new Map<string, IssueUser>();
      for (const id of assigneeIdsOf(event)) {
        const user = byId.get(id);
        if (user !== undefined) assignees.set(id, user);
      }
      return {
        event,
        actor:
          author === undefined ? null : { ...author, formerMember: !activeIds.has(event.actorId) },
        assignees,
      };
    });
  }
}

function assigneeIdsOf(event: IssueEvent): string[] {
  if (!(event instanceof IssueUpdatedEvent)) return [];
  const { change } = event;
  if (!(change instanceof IssueEventValueChange) || change.field !== IssueFields.Assignee)
    return [];
  return [change.from, change.to].filter((id): id is string => typeof id === 'string');
}
