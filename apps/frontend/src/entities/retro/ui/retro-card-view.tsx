import type { RetroCard } from '@takt/contracts';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface RetroCardViewProps {
  card: RetroCard;
  /** The avatar of the author. The caller draws it, because entities do not import each other. */
  avatar?: ReactNode;
  /** The actions of the card, for example «Изменить» and «Удалить». */
  actions?: ReactNode;
  /** Replaces the text of the card, for example with an editor. */
  content?: ReactNode;
}

/** One card of the retro board: the author and the plain text. It has no actions of its own. */
export function RetroCardView({ card, avatar, actions, content }: RetroCardViewProps) {
  const { t } = useTranslation('issue');
  const { author } = card;
  return (
    <article className="flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm">
      <header className="flex items-center gap-2">
        {avatar}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          <span className="font-medium wrap-anywhere">
            {author ? author.name : t('deletedUser')}
          </span>
          {author?.formerMember ? (
            <span className="text-muted-foreground">{t('comments.formerMember')}</span>
          ) : null}
        </div>
      </header>
      {content ?? <p className="whitespace-pre-wrap wrap-anywhere">{card.text}</p>}
      {actions ? <div className="flex flex-wrap justify-end gap-1">{actions}</div> : null}
    </article>
  );
}
