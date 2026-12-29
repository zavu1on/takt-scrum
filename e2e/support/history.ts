import {
  expect,
  type Account,
  type IssueSummary,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { projectUrl } from './sprint-board';

const APP_ORIGIN = 'http://localhost:3000';

interface SprintDates {
  startDate: string;
  endDate: string;
}

/**
 * Writes the history of one project through the API, each request at its own server time.
 *
 * @param sprintDates the dates of a sprint that is created or started without its own ones.
 */
export function history(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  sprintDates: SprintDates,
) {
  const base = projectUrl(organization, project);
  const send = async (
    method: 'post' | 'put' | 'patch' | 'delete',
    url: string,
    time: string,
    data: unknown,
    status: number,
  ) => {
    const response = await account.api[method](url, {
      headers: { Origin: APP_ORIGIN, 'X-Takt-Now': time },
      data,
    });
    expect(response.status(), `${method} ${url} at ${time}`).toBe(status);
    return response;
  };
  return {
    async createIssue(time: string, title: string, storyPoints?: number) {
      const response = await send(
        'post',
        `${base}/issues`,
        time,
        { type: 'task', title, storyPoints },
        201,
      );
      return (await response.json()) as IssueSummary;
    },
    async createSprint(time: string, name: string, dates = sprintDates) {
      const response = await send('post', `${base}/sprints`, time, { name, ...dates }, 201);
      return ((await response.json()) as { id: string }).id;
    },
    async move(time: string, issue: IssueSummary, sprintId: string | null) {
      const body = { sprintId, afterIssueId: null };
      await send('put', `${base}/issues/${issue.id}/backlog-position`, time, body, 204);
    },
    async start(time: string, sprintId: string, dates = sprintDates) {
      const body = { goal: 'Запустить онбординг', ...dates };
      await send('post', `${base}/sprints/${sprintId}/start`, time, body, 200);
    },
    async complete(time: string, sprintId: string) {
      const body = { openIssuesTo: 'backlog' };
      await send('post', `${base}/sprints/${sprintId}/complete`, time, body, 200);
    },
    async update(
      time: string,
      issue: IssueSummary,
      changes: { status?: 'in_progress' | 'done'; storyPoints?: number },
    ) {
      await send('patch', `${base}/issues/${issue.key}`, time, changes, 200);
    },
    async block(time: string, issue: IssueSummary, reason: string) {
      const body = { reason, blockingIssueId: null };
      await send('put', `${base}/issues/${issue.key}/blocker`, time, body, 200);
    },
    async unblock(time: string, issue: IssueSummary) {
      await send('delete', `${base}/issues/${issue.key}/blocker`, time, undefined, 200);
    },
    /** Sends the check-in of the account. Only the confidence matters to the reports. */
    async checkIn(time: string, sprintId: string, confidence: number) {
      const body = { doneText: 'Сделал', planText: 'Сделаю', blockersText: null, confidence };
      await send('post', `${base}/sprints/${sprintId}/check-ins`, time, body, 201);
    },
  };
}

/** The story points of the issues of one sprint. `undefined` is an issue without an estimate. */
interface SprintWork {
  /** In the sprint at its start and done. */
  done?: Array<number | undefined>;
  /** In the sprint at its start and not done. */
  left?: Array<number | undefined>;
  /** Added after the start and done. */
  added?: number[];
}

/**
 * Runs one sprint from its creation to its completion.
 *
 * @param at the server time of an hour of the day on which the whole sprint happens.
 */
export async function completedSprint(
  write: ReturnType<typeof history>,
  name: string,
  at: (hour: number) => string,
  { done = [], left = [], added = [] }: SprintWork,
) {
  const createIssues = async (hour: number, points: Array<number | undefined>) => {
    const issues: IssueSummary[] = [];
    for (const [index, storyPoints] of points.entries()) {
      issues.push(await write.createIssue(at(hour), `${name}, задача ${index + 1}`, storyPoints));
    }
    return issues;
  };
  const doneIssues = await createIssues(9, done);
  const leftIssues = await createIssues(9, left);
  const sprintId = await write.createSprint(at(9), name);
  for (const issue of [...doneIssues, ...leftIssues]) await write.move(at(9), issue, sprintId);
  await write.start(at(10), sprintId);
  const addedIssues = await createIssues(11, added);
  for (const issue of addedIssues) await write.move(at(11), issue, sprintId);
  for (const issue of [...doneIssues, ...addedIssues]) {
    await write.update(at(12), issue, { status: 'done' });
  }
  await write.complete(at(13), sprintId);
}
