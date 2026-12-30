import { OrganizationRoles } from '../src/modules/organizations/domain/organization-roles.js';
import { ScrumRoles } from '../src/modules/projects/domain/project-access.js';
import { ProjectRoles } from '../src/modules/projects/domain/project-roles.js';

// The seed recognises its own rows by these ids, so they never change between versions.

export const DEMO_ORGANIZATION = {
  id: '01990000-0000-7000-8000-00000000de00',
  name: 'Takt Demo',
  slug: 'takt-demo',
  timezone: 'Europe/Moscow',
} as const;

/** The password of every demo user. It is public, so the seed works only with a local database. */
export const DEMO_PASSWORD = 'takt-demo';

export interface DemoUser {
  id: string;
  name: string;
  email: string;
  organizationRole: OrganizationRoles;
  /** The role in every demo project. */
  projectRole: ProjectRoles;
  scrumRole: ScrumRoles | null;
}

/** The founder of the organization. */
export const DEMO_OWNER: DemoUser = {
  id: '01990000-0000-7000-8000-00000000de01',
  name: 'Олег Громов',
  email: 'oleg@demo.takt.local',
  organizationRole: OrganizationRoles.Owner,
  projectRole: ProjectRoles.Lead,
  scrumRole: null,
};

export const DEMO_USERS: readonly DemoUser[] = [
  DEMO_OWNER,
  {
    id: '01990000-0000-7000-8000-00000000de02',
    name: 'Аня Лебедева',
    email: 'anya@demo.takt.local',
    organizationRole: OrganizationRoles.Admin,
    projectRole: ProjectRoles.Member,
    scrumRole: ScrumRoles.ScrumMaster,
  },
  {
    id: '01990000-0000-7000-8000-00000000de03',
    name: 'Дмитрий Орлов',
    email: 'dmitry@demo.takt.local',
    organizationRole: OrganizationRoles.Member,
    projectRole: ProjectRoles.Member,
    scrumRole: ScrumRoles.ProductOwner,
  },
  {
    id: '01990000-0000-7000-8000-00000000de04',
    name: 'Илья Соколов',
    email: 'ilya@demo.takt.local',
    organizationRole: OrganizationRoles.Member,
    projectRole: ProjectRoles.Member,
    scrumRole: ScrumRoles.Developer,
  },
  {
    id: '01990000-0000-7000-8000-00000000de05',
    name: 'Марк Зимин',
    email: 'mark@demo.takt.local',
    organizationRole: OrganizationRoles.Member,
    projectRole: ProjectRoles.Member,
    scrumRole: ScrumRoles.Developer,
  },
];
