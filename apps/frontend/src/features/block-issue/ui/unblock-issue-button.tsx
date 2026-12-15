import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { useUnblockIssueMutation } from '../api/use-unblock-issue-mutation';

interface UnblockIssueButtonProps {
  organizationId: string;
  projectKey: string;
  /** The key of the card, like `TKT-1`. */
  issueKey: string;
}

/** «Снять блокировку»: removes the block at once, without a confirmation. */
export function UnblockIssueButton({
  organizationId,
  projectKey,
  issueKey,
}: UnblockIssueButtonProps) {
  const { t } = useTranslation('issue');
  const unblock = useUnblockIssueMutation(organizationId, projectKey, issueKey);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={unblock.isPending}
      onClick={() => unblock.mutate()}
    >
      {unblock.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
      {t('blocker.unblock')}
    </Button>
  );
}
