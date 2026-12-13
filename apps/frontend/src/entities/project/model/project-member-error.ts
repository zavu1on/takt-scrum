import { ApiRequestError } from '@/shared/api/http';

/** The value of a scrum role select that stands for «Без скрам-роли». */
export const NO_SCRUM_ROLE = 'none';

/**
 * The i18n key (namespace `projects`) of the message for a failed change or removal of a project member.
 * @param error What the request threw.
 */
export function projectMemberErrorKey(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.apiError.code === 'LAST_PROJECT_LEAD') return 'members.errors.lastLead';
    if (error.status === 403) return 'members.errors.forbidden';
  }
  return 'members.errors.changeFailed';
}
