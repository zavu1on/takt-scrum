import type { MemberResponse, OrganizationRole } from '@takt/contracts';

export interface MemberFilter {
  /** Text to find in the name or the email, case does not matter. */
  query: string;
  role: OrganizationRole | 'all';
}

/** Keeps the members whose name or email contains the query and whose role matches the filter. */
export function filterMembers(members: readonly MemberResponse[], filter: MemberFilter) {
  const query = filter.query.trim().toLocaleLowerCase();
  return members.filter(
    (member) =>
      (filter.role === 'all' || member.role === filter.role) &&
      (query === '' ||
        member.name.toLocaleLowerCase().includes(query) ||
        member.email.toLocaleLowerCase().includes(query)),
  );
}
