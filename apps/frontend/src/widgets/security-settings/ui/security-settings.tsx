import { useQuery } from '@tanstack/react-query';
import { Check, GitBranch, KeyRound } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { linkedAccountsQuery, oauthErrorText, useCurrentUser } from '@/entities/session';
import { ChangeEmailForm } from '@/features/change-email';
import { ChangePasswordForm, SetPasswordButton } from '@/features/change-password';
import { LinkGithubButton } from '@/features/link-github';
import { Alert, AlertDescription } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';
import { Expandable } from '@/shared/ui/expandable';
import { Skeleton } from '@/shared/ui/skeleton';

const METHODS = {
  credential: { labelKey: 'methods.credential', Icon: KeyRound },
  github: { labelKey: 'methods.github', Icon: GitBranch },
} as const;

type OpenForm = 'email' | 'password' | null;

/** The «Безопасность» section: email, password and sign-in methods. Only one form is open at a time. */
export function SecuritySettings() {
  const { t } = useTranslation('security');
  const { t: tErrors } = useTranslation(['errors']);
  const { data: user } = useCurrentUser();
  const { data: linked } = useQuery(linkedAccountsQuery);
  const [searchParams] = useSearchParams();
  const [openForm, setOpenForm] = useState<OpenForm>(null);
  const ids = { email: useId(), password: useId(), methods: useId() };

  // With `emailVerified` the `error` parameter describes a failed email verification instead.
  const linkError = searchParams.has('emailVerified') ? null : searchParams.get('error');

  const heading = (
    <h2 id="security-heading" className="text-lg font-semibold">
      {t('title')}
    </h2>
  );

  if (!user || !linked) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4">
        {heading}
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  const hasPassword = linked.includes('credential');
  const methods = linked.filter((id): id is keyof typeof METHODS => id in METHODS);
  const toggle = (form: Exclude<OpenForm, null>) =>
    setOpenForm((cur) => (cur === form ? null : form));
  const close = () => setOpenForm(null);

  return (
    <section aria-labelledby="security-heading" className="flex flex-col gap-4">
      {heading}
      <Card>
        <CardHeader>
          <CardTitle>{t('card')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div role="group" aria-labelledby={ids.email} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p id={ids.email} className="text-sm font-medium">
                  {t('email.title')}
                </p>
                <p className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
                  <span className="break-all">{user.email}</span>
                  <span aria-hidden="true">·</span>
                  {user.emailVerified ? (
                    <span className="inline-flex items-center gap-1 text-success-text">
                      {t('email.verified')}
                      <Check className="size-3.5" aria-hidden="true" />
                    </span>
                  ) : (
                    <span>{t('email.unverified')}</span>
                  )}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                aria-expanded={openForm === 'email'}
                onClick={() => toggle('email')}
              >
                {t('change')}
              </Button>
            </div>
            <Expandable open={openForm === 'email'}>
              <ChangeEmailForm open={openForm === 'email'} onDone={close} onCancel={close} />
            </Expandable>
          </div>

          <hr className="border-border" />

          <div role="group" aria-labelledby={ids.password} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <p id={ids.password} className="text-sm font-medium">
                  {t('password.title')}
                </p>
                <p className="text-sm text-muted-foreground">
                  {hasPassword ? t('password.masked') : t('password.notSet')}
                </p>
              </div>
              {hasPassword ? (
                <Button
                  type="button"
                  variant="outline"
                  aria-expanded={openForm === 'password'}
                  onClick={() => toggle('password')}
                >
                  {t('change')}
                </Button>
              ) : (
                <SetPasswordButton email={user.email} />
              )}
            </div>
            {hasPassword && (
              <Expandable open={openForm === 'password'}>
                <ChangePasswordForm
                  open={openForm === 'password'}
                  onDone={close}
                  onCancel={close}
                />
              </Expandable>
            )}
          </div>

          <hr className="border-border" />

          <div className="flex flex-col gap-2">
            <p id={ids.methods} className="text-sm font-medium">
              {t('methods.title')}
            </p>
            <ul aria-labelledby={ids.methods} className="flex flex-col gap-1 text-sm">
              {methods.map((id) => {
                const { labelKey, Icon } = METHODS[id];
                return (
                  <li key={id} className="flex items-center gap-2">
                    <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                    {t(labelKey)}
                  </li>
                );
              })}
            </ul>
            <div className="flex">
              <LinkGithubButton />
            </div>
            {linkError && (
              <Alert variant="destructive" className="animate-in fade-in">
                <AlertDescription>{tErrors(oauthErrorText(linkError))}</AlertDescription>
              </Alert>
            )}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
