import type { OrganizationRole } from '@takt/contracts';

/** Owners and admins manage the organization: its settings, members and invitations. */
export function canManage(role: OrganizationRole): boolean {
  return role === 'owner' || role === 'admin';
}
