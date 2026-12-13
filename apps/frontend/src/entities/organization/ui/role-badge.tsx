import type { OrganizationRole } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/shared/ui/badge';

/** The role of a member in the organization. */
export function RoleBadge({ role }: { role: OrganizationRole }) {
  const { t } = useTranslation('organizations');
  return <Badge variant={role === 'owner' ? 'default' : 'secondary'}>{t(`roles.${role}`)}</Badge>;
}
