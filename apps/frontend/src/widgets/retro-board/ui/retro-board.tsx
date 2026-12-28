import { RETRO_COLUMNS, type RetroCard, type RetroColumn } from '@takt/contracts';
import { Pencil } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RetroCardView } from '@/entities/retro';
import { UserAvatar } from '@/entities/user';
import { AddRetroCardForm } from '@/features/add-retro-card';
import { DeleteRetroCardButton } from '@/features/delete-retro-card';
import { EditRetroCardForm } from '@/features/edit-retro-card';
import { Button } from '@/shared/ui/button';

function AuthorAvatar({ author }: { author: RetroCard['author'] }) {
  const { t } = useTranslation('issue');
  // A deleted account has no id and no photo, only the colour and initials of its stand-in name.
  const user = author
    ? { id: author.userId, name: author.name, avatarUrl: author.avatarUrl }
    : { id: '', name: t('deletedUser'), avatarUrl: null };
  return <UserAvatar user={user} decorative size="sm" />;
}

/**
 * Puts back the cards with an open edit field that are gone from the retro. The order is from the
 * newest, and ids grow with time.
 */
function withEdited(cards: RetroCard[], editing: RetroCard[]) {
  const shown = [...cards];
  for (const card of editing) {
    if (shown.some((item) => item.id === card.id)) continue;
    const older = shown.findIndex((item) => item.id < card.id);
    shown.splice(older === -1 ? shown.length : older, 0, card);
  }
  return shown;
}

interface BoardProps {
  organizationId: string;
  projectKey: string;
  /** The number as it stands in the address. */
  sprintNumber: string;
  /** Tells whether the user has the `join_retro` permission. */
  canJoin: boolean;
}

function Column({
  column,
  cards,
  canJoin,
  ...target
}: BoardProps & { column: RetroColumn; cards: RetroCard[] }) {
  const { t } = useTranslation('retro');
  const headingId = useId();
  // The open edit fields, each with its card as it was when the field opened. A read of the retro
  // may drop the card, and the typed text must stay on the screen.
  const [editing, setEditing] = useState<RetroCard[]>([]);
  // The card whose field was closed last: its «Изменить» takes the focus back.
  const [edited, setEdited] = useState<string | null>(null);
  const shown = withEdited(cards, editing);
  // The button of a deleted card is gone, so the focus moves to the heading of the column. It moves
  // after the card has left: until then the confirmation dialog holds the focus.
  const heading = useRef<HTMLHeadingElement>(null);
  const deleted = useRef<string | null>(null);
  useEffect(() => {
    if (!deleted.current || cards.some((card) => card.id === deleted.current)) return;
    deleted.current = null;
    heading.current?.focus();
  }, [cards]);
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <div className="flex items-baseline gap-2">
        <h3
          ref={heading}
          id={headingId}
          tabIndex={-1}
          className="rounded-sm font-display text-base font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {t(`columns.${column}`)}
        </h3>
        <span className="text-sm text-muted-foreground tabular-nums">{shown.length}</span>
      </div>
      {canJoin && <AddRetroCardForm {...target} column={column} />}
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((card) => {
            const draft = editing.find((item) => item.id === card.id);
            return (
              <li key={card.id}>
                <RetroCardView
                  card={card}
                  avatar={<AuthorAvatar author={card.author} />}
                  content={
                    draft && (
                      <EditRetroCardForm
                        {...target}
                        card={draft}
                        onDone={(hadFocus) => {
                          setEditing((open) => open.filter((item) => item.id !== card.id));
                          setEdited(hadFocus ? card.id : null);
                          // A deleted card leaves with its field, and has no button to return to.
                          if (hadFocus && !cards.some((item) => item.id === card.id)) {
                            heading.current?.focus();
                          }
                        }}
                      />
                    )
                  }
                  actions={
                    !draft &&
                    (card.canEdit || card.canDelete) && (
                      <>
                        {card.canEdit && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            autoFocus={edited === card.id}
                            onClick={() => setEditing((open) => [...open, card])}
                          >
                            <Pencil aria-hidden />
                            {t('card.edit')}
                          </Button>
                        )}
                        {card.canDelete && (
                          <DeleteRetroCardButton
                            {...target}
                            cardId={card.id}
                            onDeleted={() => {
                              deleted.current = card.id;
                            }}
                          />
                        )}
                      </>
                    )
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The three columns of a retro. The cards keep the order of the server, from the newest. */
export function RetroBoard({ cards, ...board }: BoardProps & { cards: RetroCard[] }) {
  return (
    <div className="grid gap-6 lg:grid-cols-3 lg:gap-4">
      {RETRO_COLUMNS.map((column) => (
        <Column
          key={column}
          {...board}
          column={column}
          cards={cards.filter((c) => c.column === column)}
        />
      ))}
    </div>
  );
}
