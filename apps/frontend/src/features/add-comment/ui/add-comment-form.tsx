import type { JSONContent } from '@tiptap/react';
import { Loader2 } from 'lucide-react';
import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { RichTextEditor, type MentionCandidate } from '@/shared/ui/rich-text';
import { useAddCommentMutation } from '../api/use-add-comment-mutation';

interface AddCommentFormProps {
  organizationId: string;
  projectKey: string;
  /** The key of the card, like `TKT-1`. */
  issueKey: string;
  /** The members that `@` can mention. */
  candidates: MentionCandidate[];
}

/** The editor of a new comment with «Отправить». `Ctrl+Enter` or `Cmd+Enter` sends it too. */
export function AddCommentForm({
  organizationId,
  projectKey,
  issueKey,
  candidates,
}: AddCommentFormProps) {
  const { t } = useTranslation('issue');
  const add = useAddCommentMutation(organizationId, projectKey, issueKey);
  const [draft, setDraft] = useState<JSONContent | null>(null);
  // The editor reads `value` only once, so a new key gives an empty editor after a send.
  const [editorKey, setEditorKey] = useState(0);

  function send() {
    if (!draft || add.isPending) return;
    add.mutate(draft, {
      onSuccess: () => {
        setDraft(null);
        setEditorKey((key) => key + 1);
      },
    });
  }

  // Capture phase: the editor binds `Mod-Enter` to a line break and would swallow the key.
  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    // A popover of the editor is a portal, and its keys reach this form through React.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      send();
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    send();
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-2"
      onKeyDownCapture={handleKeyDown}
      onSubmit={handleSubmit}
    >
      <RichTextEditor
        key={editorKey}
        // The editor starts again after a send, and the author goes on typing in it.
        autoFocus={editorKey > 0}
        value={draft}
        onChange={setDraft}
        mentions={{ candidates }}
        aria-label={t('comments.editor')}
      />
      <div>
        <Button type="submit" size="sm" disabled={!draft || add.isPending}>
          {add.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
          {t('comments.send')}
        </Button>
      </div>
    </form>
  );
}
