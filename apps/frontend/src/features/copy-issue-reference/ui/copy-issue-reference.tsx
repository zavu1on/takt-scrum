import { Copy, Link } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useCurrentOrganization } from '@/entities/organization';
import { useHotkey, useHotkeysSetting } from '@/shared/lib/hotkeys';
import { Button } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';

interface CopyIssueReferenceProps {
  /** The key of the issue, like `TKT-1`. */
  issueKey: string;
}

/** The buttons that copy the key and the link of an issue. The key `C` copies the key. */
export function CopyIssueReference({ issueKey }: CopyIssueReferenceProps) {
  const { t } = useTranslation('issue');
  const { enabled } = useHotkeysSetting();
  const { organization } = useCurrentOrganization();

  async function copy(text: string, success: string) {
    try {
      // A missing `navigator.clipboard` throws here too, so it is told like a refusal.
      await navigator.clipboard.writeText(text);
      toast.success(success);
    } catch {
      toast.error(t('copy.failed'));
    }
  }

  const copyKey = () => void copy(issueKey, t('copy.keyCopied', { key: issueKey }));
  useHotkey('c', copyKey);

  // The direct address of the card: without the board and without the filters of the page.
  function copyLink() {
    const [projectKey] = issueKey.split('-');
    const path = `/o/${organization?.slug}/p/${projectKey}/issues/${issueKey}`;
    void copy(window.location.origin + path, t('copy.linkCopied'));
  }

  return (
    <div className="flex items-center">
      <Button
        variant="ghost"
        size="xs"
        aria-label={t('copy.key')}
        aria-keyshortcuts={enabled ? 'C' : undefined}
        title={t('copy.key')}
        onClick={copyKey}
      >
        <Copy aria-hidden />
        {enabled && (
          <Kbd aria-hidden className="hidden md:inline-flex">
            C
          </Kbd>
        )}
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t('copy.link')}
        title={t('copy.link')}
        onClick={copyLink}
      >
        <Link aria-hidden />
      </Button>
    </div>
  );
}
