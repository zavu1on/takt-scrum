import { useTranslation } from 'react-i18next';
import { sprintDaysLeft } from '../model/sprint-days-left';

interface SprintDaysLeftTextProps {
  /** The last day of the sprint as `YYYY-MM-DD`. */
  endDate: string;
  /** The time zone of the organization: it decides which day is today. */
  timeZone: string;
}

/** Says how many days are left to the end of a sprint. */
export function SprintDaysLeftText({ endDate, timeZone }: SprintDaysLeftTextProps) {
  const { t } = useTranslation('sprints');
  const left = sprintDaysLeft(endDate, new Date(), timeZone);
  if (left.kind === 'left') return t('daysLeft.left', { count: left.days });
  if (left.kind === 'lastDay') return t('daysLeft.lastDay');
  return t('daysLeft.overdue', { count: left.days });
}
