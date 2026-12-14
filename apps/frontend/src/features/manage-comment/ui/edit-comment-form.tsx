import type { JSONContent } from '@tiptap/react';
import { Loader2 } from 'lucide-react';
import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { IssueComment } from '@/entities/comment';
import { Button } from '@/shared/ui/button';
import { RichTextEditor, type MentionCandidate } from '@/shared/ui/rich-text';
import { useEditCommentMutation } from '../api/use-edit-comment-mutation';

interface EditCommentFormProps {
  comment: IssueComment;
  organizationId: string;
  projectKey: string;
  /** The key of the card, like `TKT-1`. */
  issueKey: string;
  /** The members that `@` can mention. */
  candidates: MentionCandidate[];
  /** Called after a save and after a cancel. */
  onDone: () => void;
}

/**
 * The editor of an own comment in the list, with «Сохранить» and «Отмена». `Ctrl+Enter` or
 * `Cmd+Enter` saves and `Esc` cancels. The `data-inline-editor` mark tells the card that an `Esc`
 * here belongs to the editor and must not close the card.
 */
export function EditCommentForm({
  comment,
  organizationId,
  projectKey,
  issueKey,
  candidates,
  onDone,
}: EditCommentFormProps) {
  const { t } = useTranslation('issue');
  const edit = useEditCommentMutation(organizationId, projectKey, issueKey, comment.id);
  const [draft, setDraft] = useState<JSONContent | null>(comment.body);

  function save() {
    if (!draft || edit.isPending) return;
    edit.mutate(draft, { onSuccess: onDone });
  }

  // Capture phase: the editor binds `Mod-Enter` to a line break and would swallow the key.
  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    // A popover of the editor is a portal, and its keys reach this form through React.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      save();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onDone();
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    save();
  }

  return (
    <form
      data-inline-editor
      noValidate
      className="flex flex-col gap-2"
      onKeyDownCapture={handleKeyDown}
      onSubmit={handleSubmit}
    >
      <RichTextEditor
        autoFocus
        value={comment.body}
        onChange={setDraft}
        mentions={{ candidates }}
        aria-label={t('comments.editLabel')}
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!draft || edit.isPending}>
          {edit.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
          {t('edit.save')}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>
          {t('edit.cancel')}
        </Button>
      </div>
    </form>
  );
}
