import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { AcceptanceCriteria } from '../../domain/acceptance-criteria.js';
import { BacklogRank } from '../../domain/backlog-rank.js';
import { exampleBacklog, type ExampleLocales } from '../../domain/example-backlog.js';
import { IssueDescription } from '../../domain/issue-description.js';
import { IssueTypes } from '../../domain/issue-enums.js';
import { IssueCreatedEvent } from '../../domain/issue-event.js';
import { IssueTitle } from '../../domain/issue-title.js';
import { Issue, type EpicRef, type IssueChanges } from '../../domain/issue.js';
import { StoryPoints } from '../../domain/story-points.js';
import { Clock } from '../ports/clock.js';
import { ExampleProjects, type ExampleCreatorRole } from '../ports/example-projects.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { IssueNumberSequence } from '../ports/issue-number-sequence.js';
import { IssueRepository } from '../ports/issue.repository.js';

export interface CreateExampleProjectCommand {
  organizationId: string;
  /** The active membership of the current user. */
  membershipId: string;
  organizationRole: ExampleCreatorRole;
  /** The current user, the reporter of the issues. */
  userId: string;
  locale: ExampleLocales;
}

interface NewIssue {
  type: IssueTypes;
  title: string;
  storyPoints: number | null;
  /** What `Issue.create` does not take. */
  details: IssueChanges;
}

/** Creates the example project with its epics and issues, all or nothing. */
@Injectable()
export class CreateExampleProjectUseCase {
  constructor(
    private readonly projects: ExampleProjects,
    private readonly issues: IssueRepository,
    private readonly sequence: IssueNumberSequence,
    private readonly unitOfWork: UnitOfWork,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
  ) {}

  /**
   * The issues are not created through `CreateIssueUseCase` and `UpdateIssueUseCase`, so the
   * history of each one has only its creation and no changes that the user did not make.
   * @returns the key of the new project
   * @throws the errors of the projects context when the user may not create a project or
   * every variant of the key is taken
   */
  execute(command: CreateExampleProjectCommand): Promise<{ key: string }> {
    const example = exampleBacklog(command.locale);
    return this.unitOfWork.run(async () => {
      const project = await this.projects.create({
        organizationId: command.organizationId,
        membershipId: command.membershipId,
        organizationRole: command.organizationRole,
        key: example.key,
        name: example.name,
        description: example.description,
      });
      let rank = BacklogRank.first();
      const add = async ({ type, title, storyPoints, details }: NewIssue): Promise<EpicRef> => {
        const createdAt = this.clock.now();
        const issue = Issue.create({
          id: newId(),
          organizationId: command.organizationId,
          projectId: project.id,
          number: await this.sequence.next(command.organizationId, project.id),
          type,
          title: IssueTitle.of(title),
          storyPoints: storyPoints === null ? null : StoryPoints.of(storyPoints),
          reporterId: command.userId,
          rank,
          createdAt,
        });
        issue.apply(details, { hasChildren: false, now: createdAt });
        rank = BacklogRank.after(rank);
        await this.issues.add(issue);
        await this.activity.append([
          IssueCreatedEvent.of({
            id: newId(),
            organizationId: issue.organizationId,
            projectId: issue.projectId,
            issueId: issue.id,
            actorId: command.userId,
            occurredAt: createdAt,
          }),
        ]);
        return issue;
      };

      // The epics go first, so that they get the first numbers and the issues can refer to them.
      const epics: EpicRef[] = [];
      for (const title of example.epics) {
        epics.push(await add({ type: IssueTypes.Epic, title, storyPoints: null, details: {} }));
      }
      for (const issue of example.issues) {
        await add({
          type: issue.type,
          title: issue.title,
          storyPoints: issue.storyPoints,
          details: {
            description: IssueDescription.of(paragraph(issue.description)),
            acceptanceCriteria: AcceptanceCriteria.of(
              issue.acceptanceCriteria.map((text) => ({ text, done: false })),
            ),
            priority: issue.priority,
            epic: epics[issue.epicNumber - 1]!,
          },
        });
      }
      return { key: project.key };
    });
  }
}

/** A rich text document with one paragraph, the form in which a description is stored. */
function paragraph(text: string) {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}
