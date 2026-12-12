import { useParams } from 'react-router';
import { useOrganizations } from '../api/organization-queries';

/** Finds the organization of the `/o/:orgSlug` address in the list of the user. `organization` is `undefined` for a foreign slug. */
export function useCurrentOrganization() {
  const { orgSlug } = useParams();
  const { data, isPending, isError } = useOrganizations();
  return {
    organization: data?.find((organization) => organization.slug === orgSlug),
    isPending,
    isError,
  };
}
