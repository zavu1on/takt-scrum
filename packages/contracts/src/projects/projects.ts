import { z } from 'zod';
import { localeSchema } from '../auth/auth.js';
import { storableTextSchema } from '../common/storable-text.js';
import { transliterate } from '../common/transliteration.js';

export const PROJECT_KEY_MIN = 2;
export const PROJECT_KEY_MAX = 6;

/** Two to six uppercase latin letters. */
export const projectKeySchema = z
  .string()
  .regex(new RegExp(`^[A-Z]{${PROJECT_KEY_MIN},${PROJECT_KEY_MAX}}$`));
export type ProjectKey = z.infer<typeof projectKeySchema>;

const FALLBACK_PROJECT_KEY = 'PRJ';
const SINGLE_WORD_KEY_LENGTH = 3;
const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

/**
 * Builds a suggested project key from a project name. The client and the server use this one function.
 * @param name Project name as typed by the user.
 * @returns A string that passes `projectKeySchema`.
 * @example projectKeyFromName('Takt Web App') // 'TWA'
 */
export function projectKeyFromName(name: string): string {
  const words = transliterate(name.toLowerCase())
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter((word) => word.length > 0);

  if (words.length >= 2) {
    return words
      .slice(0, PROJECT_KEY_MAX)
      .map((word) => word[0])
      .join('');
  }

  const word = words[0] ?? '';
  if (word.length < PROJECT_KEY_MIN) return FALLBACK_PROJECT_KEY;

  // The first letter, then consonants, then the other letters. The picked letters keep word order.
  const picked = new Set([0]);
  const indexes = Array.from(word.slice(1), (_, i) => i + 1);
  const consonants = indexes.filter((i) => !VOWELS.has(word.charAt(i)));
  const others = indexes.filter((i) => VOWELS.has(word.charAt(i)));
  for (const i of [...consonants, ...others]) {
    if (picked.size >= SINGLE_WORD_KEY_LENGTH) break;
    picked.add(i);
  }
  return [...picked]
    .toSorted((a, b) => a - b)
    .map((i) => word.charAt(i))
    .join('');
}

export const PROJECT_NAME_MIN = 2;
export const PROJECT_NAME_MAX = 64;
export const projectNameSchema = storableTextSchema
  .trim()
  .min(PROJECT_NAME_MIN)
  .max(PROJECT_NAME_MAX);

export const PROJECT_DESCRIPTION_MAX = 2000;
export const projectDescriptionSchema = storableTextSchema.trim().max(PROJECT_DESCRIPTION_MAX);

export const SPRINT_LENGTHS = [7, 14, 21, 28] as const;
export const DEFAULT_SPRINT_LENGTH = 14;
export const sprintLengthSchema = z.union([
  z.literal(7),
  z.literal(14),
  z.literal(21),
  z.literal(28),
]);
export type SprintLength = z.infer<typeof sprintLengthSchema>;

export const PROJECT_ROLES = ['lead', 'member', 'viewer'] as const;
export const projectRoleSchema = z.enum(PROJECT_ROLES);
export type ProjectRole = z.infer<typeof projectRoleSchema>;

export const SCRUM_ROLES = ['product_owner', 'scrum_master', 'developer'] as const;
export const scrumRoleSchema = z.enum(SCRUM_ROLES);
export type ScrumRole = z.infer<typeof scrumRoleSchema>;

export const PROJECT_PERMISSIONS = [
  'view',
  'edit_issues',
  'comment',
  'move_issues',
  'rank_backlog',
  'manage_sprints',
  'check_in',
  'join_retro',
  'manage_members',
  'manage_settings',
] as const;
export const projectPermissionSchema = z.enum(PROJECT_PERMISSIONS);
export type ProjectPermission = z.infer<typeof projectPermissionSchema>;

/** The effective access of the current user in a project. */
export const projectAccessSchema = z.object({
  role: projectRoleSchema,
  scrumRole: scrumRoleSchema.nullable(),
  permissions: z.array(projectPermissionSchema),
});
export type ProjectAccess = z.infer<typeof projectAccessSchema>;

export const createProjectRequestSchema = z.strictObject({
  name: projectNameSchema,
  key: projectKeySchema,
  description: projectDescriptionSchema.optional(),
  defaultSprintDays: sprintLengthSchema.optional(),
});
export type CreateProjectRequest = z.infer<typeof createProjectRequestSchema>;

export const createExampleProjectRequestSchema = z.strictObject({ locale: localeSchema });
export type CreateExampleProjectRequest = z.infer<typeof createExampleProjectRequestSchema>;

export const exampleProjectResponseSchema = z.object({ key: projectKeySchema });
export type ExampleProjectResponse = z.infer<typeof exampleProjectResponseSchema>;

export const projectSummarySchema = z.object({
  id: z.uuid(),
  key: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  defaultSprintDays: sprintLengthSchema,
  createdAt: z.string(),
  archivedAt: z.string().nullable(),
  isFavorite: z.boolean(),
  lastOpenedAt: z.string().nullable(),
});
export type ProjectSummary = z.infer<typeof projectSummarySchema>;

export const projectResponseSchema = projectSummarySchema.extend({
  myRole: projectRoleSchema.nullable(),
  access: projectAccessSchema,
});
export type ProjectResponse = z.infer<typeof projectResponseSchema>;

export const projectsResponseSchema = z.array(projectSummarySchema);
export type ProjectsResponse = z.infer<typeof projectsResponseSchema>;

export const projectKeyAvailabilityQuerySchema = z.object({ key: z.string() });
export type ProjectKeyAvailabilityQuery = z.infer<typeof projectKeyAvailabilityQuerySchema>;

export const projectKeyAvailabilityResponseSchema = z.object({
  key: z.string(),
  available: z.boolean(),
  suggestion: projectKeySchema.nullable(),
});
export type ProjectKeyAvailabilityResponse = z.infer<typeof projectKeyAvailabilityResponseSchema>;

export const projectMemberResponseSchema = z.object({
  membershipId: z.uuid(),
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  avatarUrl: z.string().nullable(),
  role: projectRoleSchema,
  scrumRole: scrumRoleSchema.nullable(),
  addedAt: z.string(),
});
export type ProjectMemberResponse = z.infer<typeof projectMemberResponseSchema>;

export const projectMembersResponseSchema = z.array(projectMemberResponseSchema);
export type ProjectMembersResponse = z.infer<typeof projectMembersResponseSchema>;

export const addProjectMemberRequestSchema = z.strictObject({
  membershipId: z.uuid(),
  role: projectRoleSchema,
  scrumRole: scrumRoleSchema.nullable().optional(),
});
export type AddProjectMemberRequest = z.infer<typeof addProjectMemberRequestSchema>;

/** At least one field is required. `scrumRole: null` clears the scrum role. */
export const updateProjectMemberRequestSchema = z
  .strictObject({
    role: projectRoleSchema.optional(),
    scrumRole: scrumRoleSchema.nullable().optional(),
  })
  .refine((body) => body.role !== undefined || body.scrumRole !== undefined, {
    message: 'At least one field is required',
  });
export type UpdateProjectMemberRequest = z.infer<typeof updateProjectMemberRequestSchema>;

export const PROJECT_ERROR_CODES = [
  'PROJECT_NOT_FOUND',
  'PROJECT_KEY_TAKEN',
  'INVALID_PROJECT_KEY',
  'PROJECT_CREATION_FORBIDDEN',
  'FORBIDDEN_PROJECT_ROLE',
  'PROJECT_MEMBER_NOT_FOUND',
  'ORGANIZATION_MEMBER_NOT_FOUND',
  'ALREADY_PROJECT_MEMBER',
  'LAST_PROJECT_LEAD',
] as const;
export const projectErrorCodeSchema = z.enum(PROJECT_ERROR_CODES);
export type ProjectErrorCode = z.infer<typeof projectErrorCodeSchema>;
