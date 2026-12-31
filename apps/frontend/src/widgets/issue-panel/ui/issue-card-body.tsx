import type { IssueUser } from '@takt/contracts';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IssueStatusIcon, IssueTypeIcon, type IssueCard } from '@/entities/issue';
import { LabelChip } from '@/entities/label';
import { UserAvatar } from '@/entities/user';
import { BlockIssuePopover, UnblockIssueButton } from '@/features/block-issue';
import {
  AcceptanceCriteria,
  AssigneePicker,
  EditableDescription,
  EpicPicker,
  EstimatePicker,
  LabelPicker,
  PriorityPicker,
  StatusPicker,
  TypePicker,
  useUpdateIssueMutation,
} from '@/features/edit-issue';
import { useHotkeysSetting } from '@/shared/lib/hotkeys';
import { Button } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';
import { IssueBlockerBanner } from './issue-blocker-banner';
import { IssueComments } from './issue-comments';

interface PropertyProps {
  name: string;
  /** The letter of the key that opens the list, when the key works. */
  hint?: string;
  children: ReactNode;
}

function Property({ name, hint, children }: PropertyProps) {
  return (
    <>
      <dt className="flex items-center justify-between gap-1 text-muted-foreground">
        {name}
        {hint && (
          // The trigger of the list already tells the key to screen readers.
          <Kbd aria-hidden className="hidden md:inline-flex">
            {hint}
          </Kbd>
        )}
      </dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</dd>
    </>
  );
}

function UserValue({ user, empty }: { user: IssueUser | null; empty: string }) {
  if (!user) return <span className="text-muted-foreground">{empty}</span>;
  return (
    <>
      <UserAvatar
        decorative
        className="size-5"
        user={{ id: user.userId, name: user.name, avatarUrl: user.avatarUrl }}
      />
      {user.name}
    </>
  );
}

interface IssueCardBodyProps {
  card: IssueCard;
  organizationId: string;
  projectKey: string;
  /** Whether the user has `edit_issues`: the values are lists then, and text otherwise. */
  canEdit: boolean;
  /** Whether the user has `comment`: the card shows the form of a new comment then. */
  canComment: boolean;
}

/** The properties, the description and the criteria of a loaded card. */
export function IssueCardBody({
  card,
  organizationId,
  projectKey,
  canEdit,
  canComment,
}: IssueCardBodyProps) {
  const { t } = useTranslation('issue');
  const { t: tBacklog } = useTranslation('backlog');
  const update = useUpdateIssueMutation(organizationId, projectKey, card.key);
  const { enabled: hotkeysEnabled } = useHotkeysSetting();
  // Only a property that can be changed renders a list, and only the list has a key.
  const hint = (letter: string) => (canEdit && hotkeysEnabled ? letter : undefined);
  const isEpic = card.type === 'epic';
  const dash = <span className="text-muted-foreground">{t('notApplicable')}</span>;

  const status = (
    <>
      <IssueStatusIcon status={card.status} />
      {t(`status.${card.status}`)}
    </>
  );
  const type = (
    <>
      <IssueTypeIcon type={card.type} />
      {tBacklog(`types.${card.type}`)}
    </>
  );
  const estimate = card.storyPoints ?? (
    <span className="text-muted-foreground">{t('empty.estimate')}</span>
  );
  const assigneeValue = <UserValue user={card.assignee} empty={t('empty.assignee')} />;
  const epicValue = card.epic ? (
    `${card.epic.key} ${card.epic.title}`
  ) : (
    <span className="text-muted-foreground">{t('empty.epic')}</span>
  );
  const labelChips =
    card.labels.length > 0 ? (
      card.labels.map((label) => <LabelChip key={label.id} label={label} />)
    ) : (
      <span className="text-muted-foreground">{t('empty.labels')}</span>
    );
  return (
    <div className="flex flex-col gap-6 p-4">
      {card.blocker && (
        <IssueBlockerBanner
          blocker={card.blocker}
          actions={
            canEdit && (
              <div className="flex flex-wrap gap-2">
                <BlockIssuePopover
                  organizationId={organizationId}
                  projectKey={projectKey}
                  issueKey={card.key}
                  blocker={card.blocker}
                >
                  <Button variant="outline" size="sm">
                    {t('blocker.edit')}
                  </Button>
                </BlockIssuePopover>
                <UnblockIssueButton
                  organizationId={organizationId}
                  projectKey={projectKey}
                  issueKey={card.key}
                />
              </div>
            )
          }
        />
      )}
      {/* The wider column from 768 px has room for the key hint next to the longest name. */}
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-sm md:grid-cols-[7.5rem_minmax(0,1fr)]">
        <Property name={t('fields.status')} hint={hint('S')}>
          {canEdit ? (
            <StatusPicker
              hotkey="s"
              value={card.status}
              onChange={(next) => update.mutate({ changes: { status: next } })}
            >
              {status}
            </StatusPicker>
          ) : (
            status
          )}
        </Property>
        <Property name={t('fields.priority')} hint={hint('P')}>
          {canEdit ? (
            <PriorityPicker
              hotkey="p"
              value={card.priority}
              onChange={(next) => update.mutate({ changes: { priority: next } })}
            >
              {t(`priority.${card.priority}`)}
            </PriorityPicker>
          ) : (
            t(`priority.${card.priority}`)
          )}
        </Property>
        <Property name={t('fields.type')}>
          {canEdit ? (
            <TypePicker
              value={card.type}
              onChange={(next) => update.mutate({ changes: { type: next } })}
            >
              {type}
            </TypePicker>
          ) : (
            type
          )}
        </Property>
        <Property name={t('fields.estimate')} hint={isEpic ? undefined : hint('E')}>
          {isEpic ? (
            dash
          ) : canEdit ? (
            <EstimatePicker
              hotkey="e"
              value={card.storyPoints}
              onChange={(next) => update.mutate({ changes: { storyPoints: next } })}
            >
              {estimate}
            </EstimatePicker>
          ) : (
            estimate
          )}
        </Property>
        <Property name={t('fields.assignee')} hint={hint('A')}>
          {canEdit ? (
            <AssigneePicker
              hotkey="a"
              organizationId={organizationId}
              projectKey={projectKey}
              value={card.assignee}
              onChange={(assignee) =>
                update.mutate({
                  changes: { assigneeId: assignee?.userId ?? null },
                  preview: { assignee },
                })
              }
            >
              {assigneeValue}
            </AssigneePicker>
          ) : (
            assigneeValue
          )}
        </Property>
        <Property name={t('fields.epic')}>
          {isEpic ? (
            dash
          ) : canEdit ? (
            <EpicPicker
              organizationId={organizationId}
              projectKey={projectKey}
              value={card.epic}
              onChange={(epic) =>
                update.mutate({ changes: { epicId: epic?.id ?? null }, preview: { epic } })
              }
            >
              {epicValue}
            </EpicPicker>
          ) : (
            epicValue
          )}
        </Property>
        <Property name={t('fields.labels')} hint={hint('L')}>
          {labelChips}
          {canEdit && (
            <LabelPicker
              hotkey="l"
              organizationId={organizationId}
              projectKey={projectKey}
              value={card.labels}
              onChange={(labels) =>
                update.mutate({
                  changes: { labelIds: labels.map((label) => label.id) },
                  preview: { labels },
                })
              }
            />
          )}
        </Property>
        <Property name={t('fields.reporter')}>
          <UserValue user={card.reporter} empty={t('deletedUser')} />
        </Property>
        <Property name={t('fields.sprint')}>
          {card.sprint ? (
            <span>{card.sprint.name}</span>
          ) : (
            <span className="text-muted-foreground">{t('empty.sprint')}</span>
          )}
        </Property>
      </dl>
      <EditableDescription
        description={card.description}
        canEdit={canEdit}
        onSave={(description) => update.mutateAsync({ changes: { description } })}
      />
      <AcceptanceCriteria
        criteria={card.acceptanceCriteria}
        canEdit={canEdit}
        onChange={(acceptanceCriteria) => update.mutateAsync({ changes: { acceptanceCriteria } })}
      />
      <IssueComments
        organizationId={organizationId}
        projectKey={projectKey}
        issueKey={card.key}
        canComment={canComment}
      />
    </div>
  );
}
