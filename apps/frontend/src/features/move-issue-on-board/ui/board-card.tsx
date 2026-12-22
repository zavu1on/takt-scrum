import type { BoardIssue } from '@takt/contracts';
import type { ComponentProps } from 'react';
import { BoardIssueCard } from '@/entities/issue';
import { LabelChip } from '@/entities/label';
import { UserAvatar } from '@/entities/user';

interface BoardCardProps extends Omit<ComponentProps<'div'>, 'children'> {
  issue: BoardIssue;
}

/** The card of the board with the labels and the avatar of the assignee. */
export function BoardCard({ issue, ...cardProps }: BoardCardProps) {
  const { assignee, labels } = issue;
  return (
    <BoardIssueCard
      {...cardProps}
      issue={issue}
      labels={
        labels.length > 0
          ? labels.map((label) => <LabelChip key={label.id} label={label} />)
          : undefined
      }
      avatar={
        assignee && (
          <UserAvatar
            size="sm"
            user={{ id: assignee.userId, name: assignee.name, avatarUrl: assignee.avatarUrl }}
          />
        )
      }
    />
  );
}
