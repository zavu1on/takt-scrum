import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { IssueTypeIcon, issueDetailQuery } from '@/entities/issue';
import { ApiRequestError } from '@/shared/api/http';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/shared/ui/sheet';
import { Skeleton } from '@/shared/ui/skeleton';
import { BlockIssuePopover } from '@/features/block-issue';
import { CopyIssueReference } from '@/features/copy-issue-reference';
import { EditableTitle, useUpdateIssueMutation } from '@/features/edit-issue';
import { IssueActionsMenu } from './issue-actions-menu';
import { IssueCardBody } from './issue-card-body';

interface IssuePanelProps {
  organizationId: string;
  projectKey: string;
  /** The key from the address, like `TKT-1`. */
  issueKey: string;
  /** Whether the user has `edit_issues` in the project. */
  canEdit: boolean;
  /** Whether the user has `comment` in the project. */
  canComment: boolean;
  onClose: () => void;
  /** Called after the issue is deleted: the caller leaves the card and shows the backlog. */
  onDeleted: () => void;
  /** Called when the address names the issue in another form than the key of the card, like `tkt-1`. */
  onKeyResolved?: (key: string) => void;
}

function PanelSkeleton() {
  return (
    <div className="flex flex-col gap-3 p-4">
      {Array.from({ length: 6 }, (_, row) => (
        <Skeleton key={row} className="h-6 w-full" />
      ))}
    </div>
  );
}

/**
 * The card of an issue over the backlog. The panel is not modal: the backlog stays usable, and a
 * click on another row switches the card. `Esc` and the close button call `onClose`, but an `Esc`
 * in the header search only brings the focus back to the card.
 */
export function IssuePanel({
  organizationId,
  projectKey,
  issueKey,
  canEdit,
  canComment,
  onClose,
  onDeleted,
  onKeyResolved,
}: IssuePanelProps) {
  const { t } = useTranslation('issue');
  const { t: tBacklog } = useTranslation('backlog');
  const headerId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const { data, error, isPending, isRefetching, refetch } = useQuery(
    issueDetailQuery(organizationId, projectKey, issueKey),
  );
  // The card is cached under the address, so the writes use the same key until the address is the key of the card.
  const update = useUpdateIssueMutation(organizationId, projectKey, issueKey);
  const notFound = error instanceof ApiRequestError && error.status === 404;
  // A `404` on a reread means the issue was deleted meanwhile, so the cached card is not shown.
  const card = notFound ? undefined : data;
  const hasCard = Boolean(card);

  // The focus goes to the title when a card is shown, otherwise to the panel itself.
  const focusPanel = () => (titleRef.current ?? contentRef.current)?.focus();
  // Upper case, because `tkt-1` in the address is replaced by `TKT-1` and names the same issue.
  const issue = issueKey.toUpperCase();
  const focusedIssueRef = useRef(issue);
  useEffect(() => {
    const issueChanged = focusedIssueRef.current !== issue;
    focusedIssueRef.current = issue;
    const active = document.activeElement;
    // A card can arrive late, when the user already types in a field outside the panel.
    if (!issueChanged && active !== document.body && !contentRef.current?.contains(active)) return;
    focusPanel();
  }, [issue, hasCard]);

  // A move to the card from the command palette asks for the focus, also when the card is open.
  const { key: visit, state } = useLocation();
  const focusAsked = (state as { focusCard?: boolean } | null)?.focusCard === true;
  useEffect(() => {
    if (focusAsked) focusPanel();
  }, [visit, focusAsked]);

  const cardKey = card?.key;
  useEffect(() => {
    if (cardKey && cardKey !== issueKey) onKeyResolved?.(cardKey);
  }, [cardKey, issueKey, onKeyResolved]);

  function renderBody() {
    if (card)
      return (
        <IssueCardBody
          key={card.id}
          card={card}
          organizationId={organizationId}
          projectKey={projectKey}
          canEdit={canEdit}
          canComment={canComment}
        />
      );
    if (isPending) return <PanelSkeleton />;
    if (notFound) {
      return (
        <div className="flex flex-col gap-1 p-4">
          <p className="font-medium">{t('notFound.title')}</p>
          <p className="text-sm text-muted-foreground">{t('notFound.description')}</p>
        </div>
      );
    }
    return (
      <div className="p-4">
        <Alert variant="destructive">
          <AlertTitle>{t('error.title')}</AlertTitle>
          <AlertDescription>
            <Button
              variant="outline"
              size="sm"
              disabled={isRefetching}
              onClick={() => void refetch()}
            >
              {t('error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <Sheet open modal={false}>
      <SheetContent
        ref={contentRef}
        showCloseButton={false}
        // The card is not modal, so the hotkeys of the page keep working next to it.
        data-hotkeys-passthrough
        aria-labelledby={headerId}
        aria-describedby={undefined}
        aria-busy={isPending}
        // The `data-[side=right]` copies beat the default width of the sheet, which has the same variant.
        className="w-full gap-0 overflow-hidden md:w-[560px] data-[side=right]:w-full data-[side=right]:sm:max-w-none data-[side=right]:md:w-[560px]"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          // The portal mounts the content after the first run of the effect above.
          focusPanel();
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          event.preventDefault();
          // A dialog opened over the card takes `Esc` away from it only after one more render.
          // Until then this handler still gets the `Esc` pressed in that dialog.
          // The delete confirmation is an `alertdialog`.
          const dialog =
            event.target instanceof Element &&
            event.target.closest('[role="dialog"], [role="alertdialog"]');
          if (dialog && dialog !== contentRef.current) return;
          // An `Esc` in the header search only leaves the field. Radix calls this handler only when
          // the card is the top layer, so the list of results is already hidden by then.
          if (event.target instanceof Element && event.target.closest('[data-header-search]')) {
            focusPanel();
            return;
          }
          // An `Esc` in an inline editor cancels the editor, and the editor handles it itself.
          if (event.target instanceof Element && event.target.closest('[data-inline-editor]'))
            return;
          onClose();
        }}
      >
        <header id={headerId} className="flex flex-wrap items-start gap-x-3 gap-y-2 border-b p-4">
          {card && (
            <span className="mt-1 flex">
              <IssueTypeIcon type={card.type} />
              <span className="sr-only">{tBacklog(`types.${card.type}`)}</span>
            </span>
          )}
          <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
            <div className="flex items-center gap-1">
              <span className="text-sm font-medium text-muted-foreground">{issueKey}</span>
              {card && <CopyIssueReference issueKey={card.key} />}
            </div>
            {card ? (
              <EditableTitle
                key={card.id}
                ref={titleRef}
                title={card.title}
                canEdit={canEdit}
                onSave={(title) => update.mutateAsync({ changes: { title } })}
              />
            ) : (
              <SheetTitle className="sr-only">{issueKey}</SheetTitle>
            )}
          </div>
          <div className="ml-auto flex items-center gap-1">
            {card && canEdit && !card.blocker && (
              <BlockIssuePopover
                organizationId={organizationId}
                projectKey={projectKey}
                issueKey={card.key}
                blocker={null}
                align="end"
              >
                <Button variant="outline" size="sm">
                  {t('blocker.block')}
                </Button>
              </BlockIssuePopover>
            )}
            {card && canEdit && (
              <IssueActionsMenu
                organizationId={organizationId}
                projectKey={projectKey}
                issueKey={card.key}
                title={card.title}
                isEpic={card.type === 'epic'}
                onDeleted={onDeleted}
              />
            )}
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X aria-hidden />
              {t('close')}
            </Button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">{renderBody()}</div>
      </SheetContent>
    </Sheet>
  );
}
