import type { INestApplicationContext, Type } from '@nestjs/common';
import { ServerClock } from '../src/clock/server-clock.js';
import { SendCheckInUseCase } from '../src/modules/check-ins/application/use-cases/send-check-in.use-case.js';
import { AddCommentUseCase } from '../src/modules/issues/application/use-cases/add-comment.use-case.js';
import { CreateLabelUseCase } from '../src/modules/issues/application/use-cases/create-label.use-case.js';
import { CreateIssueUseCase } from '../src/modules/issues/application/use-cases/create-issue.use-case.js';
import { MoveIssueInBacklogUseCase } from '../src/modules/issues/application/use-cases/move-issue-in-backlog.use-case.js';
import { MoveIssueOnBoardUseCase } from '../src/modules/issues/application/use-cases/move-issue-on-board.use-case.js';
import { UnblockIssueUseCase } from '../src/modules/issues/application/use-cases/unblock-issue.use-case.js';
import { UpdateIssueUseCase } from '../src/modules/issues/application/use-cases/update-issue.use-case.js';
import { IssueStatuses, IssueTypes } from '../src/modules/issues/domain/issue-enums.js';
import { AddProjectMemberUseCase } from '../src/modules/projects/application/use-cases/add-project-member.use-case.js';
import { CreateProjectUseCase } from '../src/modules/projects/application/use-cases/create-project.use-case.js';
import { CreatorOrganizationRoles } from '../src/modules/projects/domain/project-creator.js';
import { TakePulseSnapshotsUseCase } from '../src/modules/pulse/application/use-cases/take-pulse-snapshots.use-case.js';
import { ListNotificationsUseCase } from '../src/modules/notifications/application/use-cases/list-notifications.use-case.js';
import { MarkAllNotificationsReadUseCase } from '../src/modules/notifications/application/use-cases/mark-all-notifications-read.use-case.js';
import { AddRetroCardUseCase } from '../src/modules/retro/application/use-cases/add-retro-card.use-case.js';
import { RetroColumns } from '../src/modules/retro/domain/retro-columns.js';
import { CompleteSprintUseCase } from '../src/modules/sprints/application/use-cases/complete-sprint.use-case.js';
import { PlanSprintUseCase } from '../src/modules/sprints/application/use-cases/plan-sprint.use-case.js';
import { StartSprintUseCase } from '../src/modules/sprints/application/use-cases/start-sprint.use-case.js';
import { checkInTexts } from './check-in-texts.js';
import type { DemoDays } from './demo-days.js';
import { DEMO_ORGANIZATION, DEMO_OWNER, DEMO_USERS, type DemoUser } from './demo-identity.js';
import { replay, type DemoEvent } from './replay.js';
import type {
  DemoComment,
  DemoProject,
  DemoSprint,
  DemoStory,
  Person,
} from './stories/story-types.js';

/** Working days of a sprint, and the ones of the active sprint that have passed. */
const SPRINT_DAYS = 10;
const PASSED_DAYS = 5;

/** The offset of the day on which the organization and its projects appear. */
export const HISTORY_START = -(SPRINT_DAYS * 3 + PASSED_DAYS + 1);

const organizationId = DEMO_ORGANIZATION.id;

function userOf(person: Person): DemoUser {
  return DEMO_USERS.find((user) => user.email.startsWith(`${person}@`))!;
}

interface ProjectState {
  id: string;
  key: string;
  story: DemoProject;
  /** Issue ids by title. */
  issues: Map<string, string>;
  /** Epic ids by title. */
  epics: Map<string, string>;
  /** Label ids by name. */
  labels: Map<string, string>;
}

/** One sprint of the story on its place in time. */
interface SprintState {
  project: ProjectState;
  story: DemoSprint;
  /** The offset of the day `n` of the sprint from the day of the run. */
  offsetOf: (n: number) => number;
  /** Working days that are part of the history. */
  passed: number;
  id: string;
  number: number;
}

/**
 * Turns the story into dated calls of the use cases of the product, so the history follows the same
 * rules as the work of people, and plays them in the order of time.
 *
 * @param members the membership ids of the demo users by user id
 */
export async function playStory(
  app: INestApplicationContext,
  story: DemoStory,
  days: DemoDays,
  members: ReadonlyMap<string, string>,
): Promise<void> {
  const events: DemoEvent[] = [];
  const at = (offset: number, time: string, run: () => Promise<unknown>) =>
    events.push({ at: days.moment(offset, time), run });
  const get = <T>(useCase: Type<T>): T => app.get(useCase, { strict: false });
  const membershipOf = (user: DemoUser) => members.get(user.id)!;

  const createProject = async (project: DemoProject, state: ProjectState) => {
    // The creator becomes the Lead of the project.
    const created = await get(CreateProjectUseCase).execute({
      organizationId,
      membershipId: membershipOf(DEMO_OWNER),
      organizationRole: CreatorOrganizationRoles.Owner,
      key: project.key,
      name: project.name,
      description: project.description,
    });
    state.id = created.id;
    for (const user of DEMO_USERS) {
      if (user === DEMO_OWNER) continue;
      await get(AddProjectMemberUseCase).execute({
        organizationId,
        actorMembershipId: membershipOf(DEMO_OWNER),
        key: project.key,
        membershipId: membershipOf(user),
        role: user.projectRole,
        scrumRole: user.scrumRole,
      });
    }
  };

  const update = (
    project: ProjectState,
    issueId: string,
    actor: DemoUser,
    changes: Parameters<UpdateIssueUseCase['execute']>[0]['changes'],
  ) =>
    get(UpdateIssueUseCase).execute({
      organizationId,
      projectId: project.id,
      projectKey: project.key,
      ref: issueId,
      actorUserId: actor.id,
      changes,
    });

  const move = (project: ProjectState, title: string, status: MoveStatus, actor: Person) =>
    get(MoveIssueOnBoardUseCase).execute({
      organizationId,
      projectId: project.id,
      projectKey: project.key,
      ref: project.issues.get(title)!,
      status,
      actorUserId: userOf(actor).id,
    });

  const createLabelsAndEpics = async (project: ProjectState) => {
    for (const name of project.story.labels ?? []) {
      const label = await get(CreateLabelUseCase).execute({
        organizationId,
        projectId: project.id,
        name,
      });
      project.labels.set(name, label.id);
    }
    for (const title of project.story.epics ?? []) {
      const epic = await get(CreateIssueUseCase).execute({
        organizationId,
        projectId: project.id,
        type: IssueTypes.Epic,
        title,
        storyPoints: null,
        reporterId: userOf('dmitry').id,
      });
      project.epics.set(title, epic.id);
    }
  };

  /** Creates an estimated issue with what the story says about it. */
  const createIssue = async (project: ProjectState, title: string, points: number) => {
    const details = project.story.details?.[title] ?? {};
    const issue = await get(CreateIssueUseCase).execute({
      organizationId,
      projectId: project.id,
      type: details.bug === true ? IssueTypes.Bug : IssueTypes.Task,
      title,
      storyPoints: points,
      reporterId: userOf('dmitry').id,
    });
    project.issues.set(title, issue.id);
    const { epic, labels, description } = details;
    if (epic !== undefined || labels !== undefined || description !== undefined) {
      await update(project, issue.id, userOf('dmitry'), {
        epicId: epic === undefined ? undefined : project.epics.get(epic)!,
        labelIds: labels?.map((name) => project.labels.get(name)!),
        description: description === undefined ? undefined : document(description.map(text)),
      });
    }
    return issue;
  };

  const addComment = (project: ProjectState, title: string, comment: DemoComment) => {
    const mentioned = comment.mention === undefined ? null : userOf(comment.mention);
    const content =
      mentioned === null
        ? [text(comment.text)]
        : [
            paragraph(
              {
                type: 'mention',
                attrs: { id: mentioned.id, label: mentioned.name, mentionSuggestionChar: '@' },
              },
              { type: 'text', text: `, ${comment.text}` },
            ),
          ];
    return get(AddCommentUseCase).execute({
      organizationId,
      projectId: project.id,
      projectKey: project.key,
      ref: project.issues.get(title)!,
      authorId: userOf(comment.by).id,
      body: document(content),
    });
  };

  /** Everyone has seen what happened before, so only the news of the last day stay unread. */
  const readNotifications = async () => {
    for (const user of DEMO_USERS) {
      const reader = { organizationId, membershipId: membershipOf(user), userId: user.id };
      const { notifications } = await get(ListNotificationsUseCase).execute(reader);
      const newest = notifications[0];
      if (newest === undefined) continue;
      await get(MarkAllNotificationsReadUseCase).execute({
        ...reader,
        through: newest.notification.id,
      });
    }
  };

  /** Creates the new issues of the sprint and puts them into it. */
  const planSprint = async (sprint: SprintState) => {
    const { project, story: planned } = sprint;
    const day = (n: number) => days.offset(sprint.offsetOf(n)).toString();
    const created = await get(PlanSprintUseCase).execute({
      organizationId,
      projectId: project.id,
      name: planned.name,
      startDate: day(1),
      endDate: day(SPRINT_DAYS),
    });
    sprint.id = created.id;
    sprint.number = created.number;
    // The numbers and the order in the sprint follow the story.
    let previous: string | null = null;
    for (const issue of planned.issues) {
      if (issue.points === undefined || issue.added !== undefined) continue;
      previous = await addToSprint(sprint, issue.title, issue.points, userOf(issue.by), previous);
    }
  };

  const addToSprint = async (
    sprint: SprintState,
    title: string,
    points: number,
    assignee: DemoUser,
    afterIssueId: string | null = null,
  ) => {
    const { project } = sprint;
    const issue = await createIssue(project, title, points);
    await update(project, issue.id, DEMO_OWNER, { assigneeId: assignee.id });
    await get(MoveIssueInBacklogUseCase).execute({
      organizationId,
      projectId: project.id,
      issueId: issue.id,
      sprintId: sprint.id,
      afterIssueId,
      actorUserId: DEMO_OWNER.id,
    });
    return issue.id;
  };

  const startSprint = (sprint: SprintState) =>
    get(StartSprintUseCase).execute({
      organizationId,
      projectId: sprint.project.id,
      sprintId: sprint.id,
      goal: sprint.story.goal,
      startDate: days.offset(sprint.offsetOf(1)).toString(),
      endDate: days.offset(sprint.offsetOf(SPRINT_DAYS)).toString(),
    });

  const sendCheckIn = (sprint: SprintState, user: DemoUser, day: number, variant: number) => {
    const { project, story: played } = sprint;
    const own = played.issues.filter((issue) => userOf(issue.by) === user);
    const linked = own.filter((issue) => issue.blocked?.day === day);
    return get(SendCheckInUseCase).execute({
      organizationId,
      membershipId: membershipOf(user),
      projectId: project.id,
      projectKey: project.key,
      sprintId: sprint.id,
      userId: user.id,
      ...checkInTexts(own, day, variant),
      confidence: Number(played.confidence[day - 1]![DEMO_USERS.indexOf(user)]),
      linkedIssueIds: linked.map((issue) => project.issues.get(issue.title)!),
    });
  };

  /** Open issues go to the next sprint, which is already planned. */
  const completeSprint = (sprint: SprintState, next: DemoSprint) =>
    get(CompleteSprintUseCase).execute({
      organizationId,
      membershipId: membershipOf(DEMO_OWNER),
      projectId: sprint.project.id,
      projectKey: sprint.project.key,
      sprintId: sprint.id,
      sprintLengthDays: 14,
      openIssuesTo: 'next_sprint',
      newSprintName: next.name,
    });

  const addRetroCards = async (sprint: SprintState) => {
    for (const { column, by, text } of sprint.story.retro ?? []) {
      await get(AddRetroCardUseCase).execute({
        organizationId,
        projectId: sprint.project.id,
        sprintNumber: sprint.number,
        userId: userOf(by).id,
        isLead: userOf(by) === DEMO_OWNER,
        canJoinRetro: true,
        column: column as RetroColumns,
        text,
      });
    }
  };

  const sprintEvents = (sprint: SprintState, next: DemoSprint | undefined) => {
    const { project, story: played, offsetOf, passed } = sprint;
    at(offsetOf(1), '09:00', () => startSprint(sprint));
    if (next !== undefined) {
      at(offsetOf(SPRINT_DAYS), '19:00', () => completeSprint(sprint, next));
      at(offsetOf(SPRINT_DAYS), '19:30', () => addRetroCards(sprint));
    }

    for (let day = 1; day <= passed; day += 1) {
      const offset = offsetOf(day);
      for (const [index, user] of DEMO_USERS.entries()) {
        at(offset, `10:0${index}`, () => sendCheckIn(sprint, user, day, day + index));
      }
    }

    for (const issue of played.issues) {
      const { title, by, points, added, start, review, done, blocked } = issue;
      for (const comment of issue.comments ?? []) {
        at(offsetOf(comment.day), '15:00', () => addComment(project, title, comment));
      }
      if (added !== undefined) {
        at(offsetOf(added), '11:30', () => addToSprint(sprint, title, points!, userOf(by)));
      }
      // Someone else accepts the work, and the assignee is told about it.
      const reviewer = DEMO_USERS[(DEMO_USERS.indexOf(userOf(by)) + 1) % DEMO_USERS.length]!;
      if (blocked?.until !== undefined) {
        at(offsetOf(blocked.until), '11:00', () =>
          get(UnblockIssueUseCase).execute({
            organizationId,
            projectId: project.id,
            projectKey: project.key,
            ref: project.issues.get(title)!,
            actorUserId: userOf(by).id,
          }),
        );
      }
      if (start !== undefined) {
        at(offsetOf(start), '12:00', () => move(project, title, IssueStatuses.InProgress, by));
      }
      if (review !== undefined) {
        at(offsetOf(review), '14:00', () => move(project, title, IssueStatuses.Review, by));
      }
      if (done !== undefined) {
        const person = reviewer.email.split('@')[0] as Person;
        at(offsetOf(done), '16:00', () => move(project, title, IssueStatuses.Done, person));
      }
    }
  };

  const sprintDays = new Set<number>();
  for (const project of story.projects) {
    const state: ProjectState = {
      id: '',
      key: project.key,
      story: project,
      issues: new Map(),
      epics: new Map(),
      labels: new Map(),
    };
    at(HISTORY_START, '09:00', () => createProject(project, state));
    at(HISTORY_START, '09:10', () => createLabelsAndEpics(state));
    for (const { title, points } of project.backlog ?? []) {
      at(HISTORY_START, '09:30', () => createIssue(state, title, points));
    }
    const sprints = project.sprints ?? [];
    for (const [index, played] of sprints.entries()) {
      const later = sprints.length - 1 - index;
      const offsetOf = (day: number) => day - PASSED_DAYS - 1 - SPRINT_DAYS * later;
      const passed = later === 0 ? PASSED_DAYS : SPRINT_DAYS;
      const sprint = { project: state, story: played, offsetOf, passed, id: '', number: 0 };
      // A following sprint is planned before the previous one ends, to take its open issues.
      if (index === 0) at(offsetOf(1), '08:00', () => planSprint(sprint));
      else at(offsetOf(0), '18:30', () => planSprint(sprint));
      sprintEvents(sprint, sprints[index + 1]);
      for (let day = 1; day <= passed; day += 1) sprintDays.add(offsetOf(day));
    }
  }

  for (const offset of sprintDays) {
    at(offset, '18:00', async () => {
      // Only the demo organization: the sprints of others must not get a snapshot of a past day.
      const { failures } = await get(TakePulseSnapshotsUseCase).execute({ organizationId });
      if (failures.length > 0) throw failures[0]!.error;
    });
  }

  // Before anything of the last working day happens.
  at(-1, '07:00', readNotifications);

  await replay(app.get(ServerClock), events);
}

const paragraph = (...content: object[]) => ({ type: 'paragraph', content });
const text = (value: string) => paragraph({ type: 'text', text: value });
/** A rich text document, as the editor of the app stores it. */
const document = (content: object[]) => ({ type: 'doc', content });

type MoveStatus = Parameters<MoveIssueOnBoardUseCase['execute']>[0]['status'];
