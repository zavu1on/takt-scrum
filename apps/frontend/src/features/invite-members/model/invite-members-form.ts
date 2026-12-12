import { ASSIGNABLE_ROLES, INVITE_MAX_EMAILS, parseInviteeEmails } from '@takt/contracts';
import { z } from 'zod';

/** Form schema. The text is split with `parseInviteeEmails`, and the messages are i18n keys. */
export const inviteMembersFormSchema = z.object({
  emails: z
    .string()
    .refine((value) => parseInviteeEmails(value).length > 0, 'invitations:invite.empty')
    .refine(
      (value) => parseInviteeEmails(value).length <= INVITE_MAX_EMAILS,
      'invitations:invite.tooMany',
    ),
  role: z.enum(ASSIGNABLE_ROLES),
});

export type InviteMembersFormValues = z.infer<typeof inviteMembersFormSchema>;
