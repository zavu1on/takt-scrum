import { useState, type ComponentProps } from 'react';
import { cn } from '@/shared/lib/utils';
import { Avatar, AvatarFallback } from '@/shared/ui/avatar';
import { avatarBackground } from '../model/avatar-color';
import { initials } from '../model/initials';

interface UserAvatarProps extends Omit<ComponentProps<typeof Avatar>, 'children'> {
  user: { id: string; name: string; avatarUrl: string | null };
  /** Hides the avatar from assistive technology, when the name is already written next to it. */
  decorative?: boolean;
}

/** The photo of the user, or their initials on a colour picked by the user id. The accessible name is the user name. */
export function UserAvatar({ user, decorative = false, className, ...props }: UserAvatarProps) {
  // A broken address falls back to the initials, so the image is tracked by address.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const photoUrl = user.avatarUrl !== failedUrl ? user.avatarUrl : null;

  return (
    <Avatar
      {...(decorative
        ? { 'aria-hidden': true }
        : photoUrl
          ? {}
          : { role: 'img', 'aria-label': user.name })}
      className={className}
      {...props}
    >
      {photoUrl ? (
        <img
          key={photoUrl}
          src={photoUrl}
          alt={decorative ? '' : user.name}
          className="aspect-square size-full animate-in rounded-full object-cover fade-in duration-(--duration-micro)"
          onError={() => setFailedUrl(user.avatarUrl)}
        />
      ) : (
        <AvatarFallback
          className={cn(avatarBackground(user.id), 'animate-in font-medium text-white fade-in')}
        >
          {initials(user.name)}
        </AvatarFallback>
      )}
    </Avatar>
  );
}
