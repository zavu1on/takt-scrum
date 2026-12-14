import type { SuggestionKeyDownProps } from '@tiptap/suggestion';
import { useImperativeHandle, useState, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';

/** A member the author can mention. `id` is the user id that the stored node keeps. */
export interface MentionCandidate {
  id: string;
  label: string;
  avatarUrl: string | null;
}

/** The handle that the suggestion plugin uses to send the keys to the list. */
export interface MentionListHandle {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean;
}

interface MentionListProps {
  items: MentionCandidate[];
  /** Inserts the chip of the chosen candidate. */
  command: (candidate: { id: string; label: string }) => void;
  ref?: Ref<MentionListHandle>;
}

/** The list of mention suggestions. It owns the selection and handles the arrow keys and Enter. `Esc` is handled by the suggestion. */
export function MentionList({ items, command, ref }: MentionListProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(0);
  // Keep the selection inside the list when the filter shortens it.
  const current = Math.min(selected, Math.max(items.length - 1, 0));

  function choose(index: number) {
    const item = items[index];
    if (item) command({ id: item.id, label: item.label });
  }

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (items.length === 0) return false;
      if (event.key === 'ArrowDown') {
        setSelected((current + 1) % items.length);
        return true;
      }
      if (event.key === 'ArrowUp') {
        setSelected((current - 1 + items.length) % items.length);
        return true;
      }
      if (event.key === 'Enter') {
        choose(current);
        return true;
      }
      return false;
    },
  }));

  return (
    <div className="w-60 max-w-[calc(100vw-1rem)] overflow-hidden rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md">
      {items.length === 0 ? (
        <p className="px-2 py-1.5 text-sm text-muted-foreground">{t('richText.mentionEmpty')}</p>
      ) : (
        <div role="listbox" aria-label={t('richText.mentionList')} className="max-h-60 overflow-y-auto">
          {items.map((item, index) => (
            <div
              key={item.id}
              role="option"
              aria-selected={index === current}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm',
                index === current && 'bg-accent text-accent-foreground',
              )}
              // Keep the focus in the editor, so the click does not close the list before it inserts the chip.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setSelected(index)}
              onClick={() => choose(index)}
            >
              <Avatar size="sm" aria-hidden>
                {item.avatarUrl ? <AvatarImage src={item.avatarUrl} alt="" /> : null}
                <AvatarFallback>{item.label.slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="truncate">{item.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
