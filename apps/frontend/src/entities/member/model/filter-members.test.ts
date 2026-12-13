import type { MemberResponse } from '@takt/contracts';
import { filterMembers } from './filter-members';

function member(name: string, role: MemberResponse['role'], email = `${name}@example.com`) {
  return {
    membershipId: `00000000-0000-4000-8000-${String(name.length).padStart(12, '0')}`,
    userId: `00000000-0000-4000-9000-${String(name.length).padStart(12, '0')}`,
    name,
    email,
    avatarUrl: null,
    role,
    joinedAt: '2030-01-01T00:00:00.000Z',
  } satisfies MemberResponse;
}

const anna = member('Анна', 'owner', 'anna@example.com');
const boris = member('Борис', 'admin', 'boris@example.com');
const vera = member('Вера', 'member', 'vera@example.com');

describe('filterMembers', () => {
  it('finds a member by a part of the name without regard to case', () => {
    expect(filterMembers([anna, boris, vera], { query: 'бор', role: 'all' })).toEqual([boris]);
  });

  it('finds a member by a part of the email', () => {
    expect(filterMembers([anna, boris, vera], { query: 'VERA@', role: 'all' })).toEqual([vera]);
  });

  it('keeps only the members with the chosen role', () => {
    expect(filterMembers([anna, boris, vera], { query: '', role: 'admin' })).toEqual([boris]);
  });

  it('combines the query and the role', () => {
    expect(filterMembers([anna, boris, vera], { query: 'бор', role: 'member' })).toEqual([]);
  });
});
