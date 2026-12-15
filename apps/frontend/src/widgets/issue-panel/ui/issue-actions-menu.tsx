import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DeleteIssueDialog } from '@/features/delete-issue';
import { Button } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';

interface IssueActionsMenuProps {
  organizationId: string;
  projectKey: string;
  /** The key of the card, like `TKT-1`. */
  issueKey: string;
  title: string;
  isEpic: boolean;
  onDeleted: () => void;
}

/** The menu «Ещё действия» of the card header. The caller shows it to users with `edit_issues`. */
export function IssueActionsMenu({ title, isEpic, onDeleted, ...issue }: IssueActionsMenuProps) {
  const { t } = useTranslation('issue');
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={t('delete.menu')}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(true)}>
            {t('delete.item')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteIssueDialog
        {...issue}
        open={confirming}
        onOpenChange={setConfirming}
        title={title}
        isEpic={isEpic}
        onDeleted={onDeleted}
      />
    </>
  );
}
