import { canCreateProjects } from './can-create-projects';

describe('canCreateProjects', () => {
  it.each(['owner', 'admin'] as const)('allows %s whatever the flag is', (role) => {
    expect(canCreateProjects(role, false)).toBe(true);
  });

  it('allows a member only when the organization flag is on', () => {
    expect(canCreateProjects('member', true)).toBe(true);
    expect(canCreateProjects('member', false)).toBe(false);
  });
});
