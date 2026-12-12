import { useState, type ComponentProps } from 'react';
import { cn } from '@/shared/lib/utils';
import { organizationInitials } from '../model/initials';

interface OrganizationLogoProps extends Omit<ComponentProps<'span'>, 'children'> {
  organization: { name: string; logoUrl: string | null };
  /** Hides the logo from assistive technology, when the name is already written next to it. */
  decorative?: boolean;
}

/** The logo of the organization, or the initials of its name on a neutral square. */
export function OrganizationLogo({
  organization,
  decorative = false,
  className,
  ...props
}: OrganizationLogoProps) {
  // A broken address falls back to the initials, so the image is tracked by address.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const logoUrl = organization.logoUrl !== failedUrl ? organization.logoUrl : null;
  const frame = cn(
    'relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted text-xs font-medium text-muted-foreground select-none',
    className,
  );

  if (logoUrl) {
    return (
      <span className={frame} {...props}>
        <img
          key={logoUrl}
          src={logoUrl}
          alt={decorative ? '' : organization.name}
          className="size-full object-cover"
          onError={() => setFailedUrl(organization.logoUrl)}
        />
      </span>
    );
  }
  return (
    <span
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': organization.name })}
      className={frame}
      {...props}
    >
      {organizationInitials(organization.name)}
    </span>
  );
}
