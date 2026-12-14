import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/shared/lib/format-date';
import { RichTextView } from '@/shared/ui/rich-text';
import type { IssueComment } from '../model/issue-comment';

interface CommentViewProps {
  comment: IssueComment;
  /** The avatar of the author. The caller draws it, because entities do not import each other. */
  avatar?: ReactNode;
  /** The actions of the comment, for example «Изменить» and «Удалить». */
  actions?: ReactNode;
  /** Replaces the text of the comment, for example with an editor. */
  content?: ReactNode;
}

/** One comment: the author, the time, the mark «изменён» and the text. It has no actions of its own. */
export function CommentView({ comment, avatar, actions, content }: CommentViewProps) {
  const { t, i18n } = useTranslation('issue');
  const { author } = comment;
  return (
    <article className="flex gap-3">
      {avatar}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <header className="flex flex-wrap items-center gap-x-2 text-sm">
          <span className="font-medium">{author ? author.name : t('deletedUser')}</span>
          {author?.formerMember ? (
            <span className="text-muted-foreground">{t('comments.formerMember')}</span>
          ) : null}
          <time dateTime={comment.createdAt} className="text-muted-foreground">
            {formatDateTime(comment.createdAt, i18n.language)}
          </time>
          {comment.editedAt ? (
            <span className="text-muted-foreground">{t('comments.edited')}</span>
          ) : null}
          {actions ? <div className="ml-auto flex gap-1">{actions}</div> : null}
        </header>
        {content ?? <RichTextView doc={comment.body} />}
      </div>
    </article>
  );
}
