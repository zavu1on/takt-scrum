import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { linkedAccountsQuery, oauthErrorText } from '@/entities/session';
import { ChangeEmailForm } from '@/features/change-email';
import { ChangePassword } from '@/features/change-password';
import { LinkGithubButton } from '@/features/link-github';
import { FieldError } from '@/shared/ui/field';

const METHOD_LABELS: Record<string, string> = { credential: 'Пароль', github: 'GitHub' };

/** The «Безопасность» block: sign-in methods and the actions to manage them. */
export function SecuritySettings() {
  const { data: linked } = useQuery(linkedAccountsQuery);
  const [searchParams] = useSearchParams();
  // With `emailVerified` the `error` parameter describes a failed email verification instead.
  const linkError = searchParams.has('emailVerified') ? null : searchParams.get('error');
  const methods = (linked ?? []).filter((id) => id in METHOD_LABELS);

  return (
    <section aria-labelledby="security-heading" className="flex w-full max-w-md flex-col gap-4">
      <h2 id="security-heading" className="text-lg font-semibold">
        Безопасность
      </h2>
      {linkError && <FieldError role="alert">{oauthErrorText(linkError)}</FieldError>}
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Способы входа</h3>
        <ul aria-label="Способы входа" className="flex flex-col gap-1 text-sm">
          {methods.map((id) => (
            <li key={id}>{METHOD_LABELS[id]}</li>
          ))}
        </ul>
        <LinkGithubButton />
      </div>
      <ChangeEmailForm />
      <ChangePassword />
    </section>
  );
}
