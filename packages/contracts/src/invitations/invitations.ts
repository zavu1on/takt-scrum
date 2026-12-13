import { z } from 'zod';
import { emailSchema } from '../auth/auth.js';
import { assignableRoleSchema } from '../organizations/organizations.js';

export const INVITATION_STATUSES = [
  'pending',
  'accepted',
  'declined',
  'revoked',
  'expired',
] as const;
export const invitationStatusSchema = z.enum(INVITATION_STATUSES);
export type InvitationStatus = z.infer<typeof invitationStatusSchema>;

export const INVITE_MAX_EMAILS = 20;
export const INVITATION_TTL_DAYS = 7;
const INVITATION_TOKEN_MAX = 128;

export const inviteMembersRequestSchema = z.strictObject({
  emails: z.array(emailSchema).min(1).max(INVITE_MAX_EMAILS),
  role: assignableRoleSchema,
});
export type InviteMembersRequest = z.infer<typeof inviteMembersRequestSchema>;

/**
 * Splits the text of the invite form into addresses.
 * Commas and line breaks separate addresses, spaces around them are removed.
 * Addresses are not validated here: the request schema does that.
 *
 * @param text Raw value of the form field.
 * @returns Non-empty trimmed parts in the original order.
 */
export function parseInviteeEmails(text: string): string[] {
  return text
    .split(/[,\r\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export const invitationTokenQuerySchema = z.object({
  token: z.string().min(1).max(INVITATION_TOKEN_MAX),
});
export type InvitationTokenQuery = z.infer<typeof invitationTokenQuerySchema>;

export const sentInvitationResponseSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  role: assignableRoleSchema,
  status: invitationStatusSchema,
  invitedByName: z.string(),
  sentAt: z.string(),
  expiresAt: z.string(),
});
export type SentInvitationResponse = z.infer<typeof sentInvitationResponseSchema>;

export const sentInvitationsResponseSchema = z.array(sentInvitationResponseSchema);
export type SentInvitationsResponse = z.infer<typeof sentInvitationsResponseSchema>;

export const invitationLinkResponseSchema = z.object({ url: z.string() });
export type InvitationLinkResponse = z.infer<typeof invitationLinkResponseSchema>;

export const incomingInvitationResponseSchema = z.object({
  id: z.uuid(),
  organization: z.object({
    name: z.string(),
    slug: z.string(),
    logoUrl: z.string().nullable(),
  }),
  role: assignableRoleSchema,
  invitedByName: z.string(),
  expiresAt: z.string(),
});
export type IncomingInvitationResponse = z.infer<typeof incomingInvitationResponseSchema>;

export const incomingInvitationsResponseSchema = z.array(incomingInvitationResponseSchema);
export type IncomingInvitationsResponse = z.infer<typeof incomingInvitationsResponseSchema>;

export const invitationPreviewResponseSchema = z.object({
  organizationName: z.string(),
  invitedByName: z.string(),
  email: z.string(),
  role: assignableRoleSchema,
  status: invitationStatusSchema,
  expiresAt: z.string(),
  accountExists: z.boolean(),
});
export type InvitationPreviewResponse = z.infer<typeof invitationPreviewResponseSchema>;

export const INVITATION_ERROR_CODES = [
  'EMAIL_NOT_VERIFIED',
  'ALREADY_MEMBER',
  'ALREADY_INVITED',
  'INVITATION_NOT_FOUND',
  'INVITATION_EXPIRED',
  'INVITATION_NOT_PENDING',
  'INVITATION_EMAIL_MISMATCH',
] as const;
export const invitationErrorCodeSchema = z.enum(INVITATION_ERROR_CODES);
export type InvitationErrorCode = z.infer<typeof invitationErrorCodeSchema>;

export const alreadyInvitedDetailsSchema = z.object({ emails: z.array(emailSchema) });
export type AlreadyInvitedDetails = z.infer<typeof alreadyInvitedDetailsSchema>;
