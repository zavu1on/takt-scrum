import { makeProjectResponse } from '@/test/projects';
import { hasProjectPermission } from './has-project-permission';

describe('hasProjectPermission', () => {
  it('allows what access.permissions lists', () => {
    const project = makeProjectResponse({
      access: { role: 'member', scrumRole: null, permissions: ['view', 'edit_issues'] },
    });
    expect(hasProjectPermission(project, 'edit_issues')).toBe(true);
    expect(hasProjectPermission(project, 'manage_members')).toBe(false);
  });

  it('allows nothing while the project is loading', () => {
    expect(hasProjectPermission(undefined, 'view')).toBe(false);
  });

  it('gives a default project every permission of a Lead', () => {
    expect(hasProjectPermission(makeProjectResponse(), 'manage_members')).toBe(true);
  });
});
