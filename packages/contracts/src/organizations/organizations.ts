import { z } from 'zod';
import { timezoneSchema } from '../auth/auth.js';
import { AVATAR_MIME_TYPES } from '../profile/profile.js';

export const SLUG_MIN = 3;
export const SLUG_MAX = 40;

/** Lowercase latin letters, digits and single hyphens inside. */
export const slugSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .min(SLUG_MIN)
  .max(SLUG_MAX);
export type Slug = z.infer<typeof slugSchema>;

const CYRILLIC_TO_LATIN: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

/**
 * Builds a suggested slug from an organization name. The client and the server use this one function.
 * @param name Organization name as typed by the user.
 * @returns A string that passes `slugSchema`.
 * @example slugify('Ромашка и Ко') // 'romashka-i-ko'
 */
export function slugify(name: string): string {
  const transliterated = Array.from(
    name.toLowerCase(),
    (char) => CYRILLIC_TO_LATIN[char] ?? char,
  ).join('');
  const slug = transliterated
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, '');
  return slug.length < SLUG_MIN ? 'org' : slug;
}

export const ORGANIZATION_NAME_MIN = 2;
export const ORGANIZATION_NAME_MAX = 64;
export const organizationNameSchema = z
  .string()
  .trim()
  .min(ORGANIZATION_NAME_MIN)
  .max(ORGANIZATION_NAME_MAX);

export const ORGANIZATION_ROLES = ['owner', 'admin', 'member'] as const;
export const organizationRoleSchema = z.enum(ORGANIZATION_ROLES);
export type OrganizationRole = z.infer<typeof organizationRoleSchema>;

/** Roles that can be given to a member. `owner` only changes hands through the ownership transfer. */
export const ASSIGNABLE_ROLES = ['admin', 'member'] as const;
export const assignableRoleSchema = z.enum(ASSIGNABLE_ROLES);
export type AssignableRole = z.infer<typeof assignableRoleSchema>;

/** ISO weekday: 1 is Monday, 7 is Sunday. */
export const weekdaySchema = z.number().int().min(1).max(7);
export const workingDaysSchema = z
  .array(weekdaySchema)
  .min(1)
  .max(7)
  .refine((days) => new Set(days).size === days.length, 'Working days must be unique');
export type WorkingDays = z.infer<typeof workingDaysSchema>;

export const createOrganizationRequestSchema = z.strictObject({
  name: organizationNameSchema,
  slug: slugSchema,
});
export type CreateOrganizationRequest = z.infer<typeof createOrganizationRequestSchema>;

export const updateOrganizationRequestSchema = z
  .strictObject({
    name: organizationNameSchema.optional(),
    slug: slugSchema.optional(),
    timezone: timezoneSchema.optional(),
    workingDays: workingDaysSchema.optional(),
    membersCanCreateProjects: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'At least one field is required',
  });
export type UpdateOrganizationRequest = z.infer<typeof updateOrganizationRequestSchema>;

export const organizationResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  logoUrl: z.string().nullable(),
  timezone: z.string(),
  workingDays: workingDaysSchema,
  membersCanCreateProjects: z.boolean(),
  role: organizationRoleSchema,
});
export type OrganizationResponse = z.infer<typeof organizationResponseSchema>;

export const myOrganizationsResponseSchema = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    logoUrl: z.string().nullable(),
    role: organizationRoleSchema,
  }),
);
export type MyOrganizationsResponse = z.infer<typeof myOrganizationsResponseSchema>;

export const slugAvailabilityResponseSchema = z.object({
  slug: z.string(),
  available: z.boolean(),
  suggestion: slugSchema.nullable(),
});
export type SlugAvailabilityResponse = z.infer<typeof slugAvailabilityResponseSchema>;

export const ORG_LOGO_MAX_BYTES = 5 * 1024 * 1024;
export const ORG_LOGO_MIME_TYPES = AVATAR_MIME_TYPES;

export const ORGANIZATION_ERROR_CODES = [
  'ORGANIZATION_NOT_FOUND',
  'FORBIDDEN_ROLE',
  'INVALID_SLUG',
  'SLUG_TAKEN',
  'OWNER_CANNOT_LEAVE',
  'OWNER_ROLE_LOCKED',
  'CANNOT_REMOVE_SELF',
  'INVALID_TRANSFER_TARGET',
  'LOGO_TOO_LARGE',
  'LOGO_INVALID_IMAGE',
] as const;
export const organizationErrorCodeSchema = z.enum(ORGANIZATION_ERROR_CODES);
export type OrganizationErrorCode = z.infer<typeof organizationErrorCodeSchema>;

export const memberResponseSchema = z.object({
  membershipId: z.uuid(),
  userId: z.uuid(),
  name: z.string(),
  email: z.string(),
  avatarUrl: z.string().nullable(),
  role: organizationRoleSchema,
  joinedAt: z.string(),
});
export type MemberResponse = z.infer<typeof memberResponseSchema>;

export const membersResponseSchema = z.array(memberResponseSchema);
export type MembersResponse = z.infer<typeof membersResponseSchema>;

export const changeMemberRoleRequestSchema = z.strictObject({ role: assignableRoleSchema });
export type ChangeMemberRoleRequest = z.infer<typeof changeMemberRoleRequestSchema>;

export const transferOwnershipRequestSchema = z.strictObject({ membershipId: z.uuid() });
export type TransferOwnershipRequest = z.infer<typeof transferOwnershipRequestSchema>;
