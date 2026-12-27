import type { CheckInDigestEntry } from '@takt/contracts';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckInAnswers, CONFIDENCE_EMOJI } from '@/entities/check-in';
import { UserAvatar } from '@/entities/user';
import { Badge } from '@/shared/ui/badge';

interface CheckInDigestRowProps {
  entry: CheckInDigestEntry;
  /** The address of the card of an issue with this key. */
  issueHref: (key: string) => string;
}

/** One check-in of the digest: a row that opens and closes the answers. */
export function CheckInDigestRow({ entry, issueHref }: CheckInDigestRowProps) {
  const { t } = useTranslation(['checkIns', 'issue']);
  const [expanded, setExpanded] = useState(false);
  const answersId = useId();
  const { author, checkIn } = entry;
  const name = author?.name ?? t('issue:deletedUser');
  const Chevron = expanded ? ChevronUp : ChevronDown;
  return (
    <li>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={expanded ? answersId : undefined}
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full items-center gap-2 rounded-sm py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <UserAvatar
          user={{ id: author?.userId ?? checkIn.id, name, avatarUrl: author?.avatarUrl ?? null }}
          decorative
          size="sm"
        />
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="min-w-0 font-medium wrap-anywhere">{name}</span>
          <span className="text-sm whitespace-nowrap">
            {`${CONFIDENCE_EMOJI[checkIn.confidence]} ${t('confidence.value', { value: checkIn.confidence })}`}
          </span>
          {checkIn.blockersText && <Badge variant="outline">{t('digest.blockers')}</Badge>}
        </span>
        <Chevron aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>
      {/* Mounted only when open, so that the page search does not find the hidden text. */}
      {expanded && (
        <div id={answersId} className="pt-1 pb-3 pl-8">
          <CheckInAnswers checkIn={checkIn} issueHref={issueHref} />
        </div>
      )}
    </li>
  );
}
