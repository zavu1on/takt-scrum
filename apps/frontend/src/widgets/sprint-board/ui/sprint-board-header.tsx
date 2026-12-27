import type { Sprint } from '@takt/contracts';
import { useNavigate } from 'react-router';
import { SprintDaysLeftText } from '@/entities/sprint';
import { CompleteSprintButton } from '@/features/complete-sprint';
import { BoardPulse } from './board-pulse';

interface SprintBoardHeaderProps {
  organizationId: string;
  projectKey: string;
  sprint: Sprint;
  /** Tells whether the user has the `manage_sprints` permission. */
  canManage: boolean;
  /** Tells that the completion dialog has opened or closed. */
  onCompletionOpenChange: (open: boolean) => void;
  /** The time zone of the organization: it decides which day is today. */
  timeZone: string;
}

/**
 * The head of the board: the name and the goal of the sprint, the days that are left, the button
 * that completes the sprint and the Pulse.
 */
export function SprintBoardHeader({
  organizationId,
  projectKey,
  sprint,
  canManage,
  onCompletionOpenChange,
  timeZone,
}: SprintBoardHeaderProps) {
  const navigate = useNavigate();
  return (
    <header className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="min-w-0 font-display text-xl leading-tight font-bold break-words">
          {sprint.name}
        </h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-sm text-muted-foreground">
            <SprintDaysLeftText endDate={sprint.endDate} timeZone={timeZone} />
          </p>
          {canManage && (
            <CompleteSprintButton
              organizationId={organizationId}
              projectKey={projectKey}
              sprint={sprint}
              onOpenChange={onCompletionOpenChange}
              onCompleted={() => void navigate(`../sprints/${sprint.number}`)}
            />
          )}
        </div>
      </div>
      {sprint.goal && <p className="wrap-anywhere text-muted-foreground">{sprint.goal}</p>}
      <BoardPulse organizationId={organizationId} projectKey={projectKey} sprint={sprint} />
    </header>
  );
}
