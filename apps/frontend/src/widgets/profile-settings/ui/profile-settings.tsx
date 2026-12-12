import { useTranslation } from 'react-i18next';
import { useCurrentUser } from '@/entities/session';
import { UserAvatar } from '@/entities/user';
import { RemoveAvatarButton } from '@/features/remove-avatar';
import { UploadAvatarButton } from '@/features/upload-avatar';
import { UpdateProfileForm } from '@/features/update-profile';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';

function ProfileSettingsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex items-center gap-4">
          <Skeleton className="size-20 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-56 max-w-full" />
            <Skeleton className="h-8 w-48" />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-5">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-9 w-full" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

/** The profile section of the settings: the photo card and the personal details. */
export function ProfileSettings() {
  const { t } = useTranslation('profile');
  const { t: tCommon } = useTranslation();
  const { data: user } = useCurrentUser();

  if (!user) return <ProfileSettingsSkeleton />;

  return (
    <section aria-labelledby="profile-heading" className="flex flex-col gap-4 pb-20">
      <h2 id="profile-heading" className="text-lg font-semibold">
        {tCommon('settings.sections.profile')}
      </h2>
      <Card>
        <CardContent className="flex items-center gap-4">
          <UserAvatar user={user} className="size-20 text-2xl" />
          <div className="flex min-w-0 flex-col gap-1">
            <h3 className="font-medium">{t('photo.title')}</h3>
            <p className="text-sm text-muted-foreground">{t('photo.hint')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <UploadAvatarButton />
              {user.avatarUrl ? <RemoveAvatarButton /> : null}
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('details.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <UpdateProfileForm user={user} />
        </CardContent>
      </Card>
    </section>
  );
}
