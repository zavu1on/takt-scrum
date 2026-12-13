import { makeMember } from '@/test/members';
import { makeProjectMember } from '@/test/projects';
import { projectMemberCandidates } from './project-member-candidates';

describe('projectMemberCandidates', () => {
  it('returns the organization members who are not in the project', () => {
    const anna = makeMember({ name: 'Анна' });
    const vera = makeMember({ name: 'Вера' });
    const gleb = makeMember({ name: 'Глеб' });
    const inProject = [
      makeProjectMember({ userId: anna.userId }),
      makeProjectMember({ userId: vera.userId }),
    ];
    expect(projectMemberCandidates([anna, vera, gleb], inProject)).toEqual([gleb]);
  });

  it('returns nothing when everyone is already in the project', () => {
    const anna = makeMember();
    expect(projectMemberCandidates([anna], [makeProjectMember({ userId: anna.userId })])).toEqual(
      [],
    );
  });
});
