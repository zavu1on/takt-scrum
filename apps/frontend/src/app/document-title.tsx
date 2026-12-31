import type { TFunction } from 'i18next';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useMatches, type Params } from 'react-router';
import { useCurrentOrganization } from '@/entities/organization';

const APP_NAME = 'Takt';
const NAMESPACES = [
  'common',
  'auth',
  'invitations',
  'organizations',
  'projects',
  'reports',
  'retro',
  'sprints',
] as const;

/** The parts of a page title before the app name. */
export type PageTitle = (t: TFunction<typeof NAMESPACES>, params: Params) => (string | undefined)[];

/** The `handle` of a page route. `organization` stands for the name of the current organization. */
export interface PageHandle {
  title: PageTitle | 'organization';
}

const isPageHandle = (handle: unknown): handle is PageHandle =>
  typeof handle === 'object' && handle !== null && 'title' in handle;

function Title({ parts }: { parts: (string | undefined)[] }) {
  // A name that is not loaded yet makes the title «Takt», not a title with a hole.
  const title = parts.every(Boolean) ? [...parts, APP_NAME].join(' · ') : APP_NAME;

  useEffect(() => {
    document.title = title;
  }, [title]);

  return null;
}

// A component of its own: only the home of an organization may load the organizations.
function OrganizationTitle() {
  const { organization } = useCurrentOrganization();
  return <Title parts={[organization?.name]} />;
}

/** Writes the title of the deepest matched page route to the document. */
export function DocumentTitle() {
  const { t } = useTranslation(NAMESPACES);
  const match = useMatches().findLast(({ handle }) => isPageHandle(handle));
  if (!match) return <Title parts={[]} />;
  const { title } = match.handle as PageHandle;
  if (title === 'organization') return <OrganizationTitle />;
  return <Title parts={title(t, match.params)} />;
}
