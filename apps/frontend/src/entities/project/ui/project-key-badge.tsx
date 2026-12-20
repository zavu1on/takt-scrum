import { cn } from '@/shared/lib/utils';

/** The project key in a monospace font on a neutral background. */
export function ProjectKeyBadge({
  projectKey,
  className,
}: {
  projectKey: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs font-medium text-muted-foreground',
        className,
      )}
    >
      {projectKey}
    </span>
  );
}
