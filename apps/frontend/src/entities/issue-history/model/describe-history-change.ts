import type { IssueHistoryAssignee, IssueHistoryChange } from '@takt/contracts';
import type { TFunction } from 'i18next';

interface Translators {
  t: TFunction<'issue'>;
  tBacklog: TFunction<'backlog'>;
}

function assigneeText(assignee: IssueHistoryAssignee, { t }: Translators) {
  if (!assignee) return t('empty.assignee');
  return assignee.name ?? t('deletedUser');
}

function field(change: IssueHistoryChange, { t }: Translators) {
  switch (change.field) {
    case 'title':
      return t('title.label');
    case 'storyPoints':
      return t('fields.estimate');
    case 'description':
    case 'acceptanceCriteria':
      return '';
    default:
      return t(`fields.${change.field}`);
  }
}

/** The text of a change: «Приоритет: Средний → Высокий», or just the fact for rich text fields. */
export function describeHistoryChange(change: IssueHistoryChange, translators: Translators) {
  const { t, tBacklog } = translators;
  const name = field(change, translators);
  const pair = (from: string, to: string) => t('history.change', { field: name, from, to });
  switch (change.field) {
    case 'title':
      return pair(change.from, change.to);
    case 'type':
      return pair(tBacklog(`types.${change.from}`), tBacklog(`types.${change.to}`));
    case 'status':
      return pair(t(`status.${change.from}`), t(`status.${change.to}`));
    case 'priority':
      return pair(t(`priority.${change.from}`), t(`priority.${change.to}`));
    case 'storyPoints': {
      const points = (value: number | null) =>
        value === null ? t('empty.estimate') : String(value);
      return pair(points(change.from), points(change.to));
    }
    case 'assignee':
      return pair(assigneeText(change.from, translators), assigneeText(change.to, translators));
    case 'epic': {
      const epic = (value: typeof change.from) =>
        value ? `${value.key} ${value.title}` : t('empty.epic');
      return pair(epic(change.from), epic(change.to));
    }
    case 'labels': {
      const changes = [
        ...change.added.map((label) => `+${label.name}`),
        ...change.removed.map((label) => `−${label.name}`),
      ].join(' ');
      return t('history.labels', { field: name, changes });
    }
    case 'description':
      return t('history.descriptionChanged');
    case 'acceptanceCriteria':
      return t('history.criteriaChanged');
  }
}
