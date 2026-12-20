import { projectRoleSchema, scrumRoleSchema } from '@takt/contracts';
import { z } from 'zod';
import { NO_SCRUM_ROLE } from '@/entities/project';

/** Form schema. The messages are i18n keys. */
export const addProjectMemberFormSchema = z.object({
  membershipId: z.string().min(1, 'projects:members.add.memberRequired'),
  role: projectRoleSchema,
  scrumRole: z.union([scrumRoleSchema, z.literal(NO_SCRUM_ROLE)]),
});

export type AddProjectMemberFormValues = z.infer<typeof addProjectMemberFormSchema>;
