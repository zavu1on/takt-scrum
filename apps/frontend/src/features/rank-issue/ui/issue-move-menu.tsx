import type { BacklogResponse, IssueSummary } from '@takt/contracts';
import { MoreHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { moveMenuTargets } from '../lib/move-menu-targets';
import { useIssueDrag } from './issue-drag-context';

interface IssueMoveMenuProps {
  issue: Pick<IssueSummary, 'id' | 'key' | 'type'>;
  backlog: BacklogResponse;
}

/**
 * The menu «Действия с задачей» of a row: the commands that move the issue to a sprint or back to
 * the backlog, as a way to do what dragging does. The caller shows it to users with `rank_backlog`.
 * It renders nothing when there is nowhere to move the issue, like for an epic.
 */
export function IssueMoveMenu({ issue, backlog }: IssueMoveMenuProps) {
  const { t } = useTranslation('backlog');
  const drag = useIssueDrag();
  const targets = moveMenuTargets(issue, backlog);
  if (targets.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t('menu.trigger', { key: issue.key })}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        {targets.map(({ sprintId, sprintName, afterIssueId }) => (
          <DropdownMenuItem
            key={sprintId ?? 'backlog'}
            onSelect={() => drag.move({ issueId: issue.id, sprintId, afterIssueId })}
          >
            {sprintName === null
              ? t('menu.moveToBacklog')
              : t('menu.moveToSprint', { name: sprintName })}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
