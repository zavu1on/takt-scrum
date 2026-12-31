import { useQuery } from '@tanstack/react-query';
import type { ProjectSummary } from '@takt/contracts';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProjectKeyBadge, projectsQuery } from '@/entities/project';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Command, CommandInput, CommandItem, CommandList } from '@/shared/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Skeleton } from '@/shared/ui/skeleton';

const SKELETON_ROWS = 3;

function matches(project: ProjectSummary, text: string) {
  return `${project.key} ${project.name}`.toLocaleLowerCase().includes(text);
}

function Message({ children }: { children: string }) {
  return (
    <p role="status" className="px-2 py-6 text-center text-muted-foreground">
      {children}
    </p>
  );
}

/** The search field and the projects. It mounts with the dialog, so the search starts empty. */
function ProjectPicker({
  organizationId,
  onSelect,
}: {
  organizationId: string;
  onSelect: (projectKey: string) => void;
}) {
  const { t } = useTranslation('projects');
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [selected, setSelected] = useState('');
  const { data, isError, refetch } = useQuery(projectsQuery(organizationId));
  const active = data?.filter((project) => project.archivedAt === null);
  const search = text.trim().toLocaleLowerCase();
  // The order of the server is kept, so the recently opened projects stay first.
  const found = active?.filter((project) => matches(project, search)) ?? [];
  // cmdk keeps the old selection when its item leaves the list, so the first one is chosen here.
  const activeValue = found.some((project) => project.key === selected)
    ? selected
    : (found[0]?.key ?? '');

  return (
    <>
      <Command
        label={t('select.search')}
        shouldFilter={false}
        value={activeValue}
        onValueChange={setSelected}
        className="h-auto p-0"
      >
        <CommandInput
          ref={inputRef}
          placeholder={t('select.search')}
          value={text}
          onValueChange={setText}
        />
        <CommandList className="mt-1">
          {found.map((project) => (
            <CommandItem
              key={project.id}
              value={project.key}
              onSelect={() => onSelect(project.key)}
            >
              <ProjectKeyBadge projectKey={project.key} />
              <span className="min-w-0 flex-1 truncate">{project.name}</span>
            </CommandItem>
          ))}
        </CommandList>
      </Command>
      {/* Outside `Command`, which takes `Enter` for itself. */}
      {isError && !data ? (
        <Alert variant="destructive">
          <AlertTitle>{t('select.error')}</AlertTitle>
          <AlertDescription>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                // The button leaves the dialog, so the focus goes back to the field.
                inputRef.current?.focus();
                void refetch();
              }}
            >
              {t('select.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : !active ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          {Array.from({ length: SKELETON_ROWS }, (_, row) => (
            <Skeleton key={row} className="h-8 w-full" />
          ))}
        </div>
      ) : active.length === 0 ? (
        <Message>{t('select.empty')}</Message>
      ) : found.length === 0 ? (
        <Message>{t('select.noMatch')}</Message>
      ) : null}
    </>
  );
}

interface SelectProjectDialogProps {
  organizationId: string;
  open: boolean;
  /** Called with `false` when the dialog closes, with a choice or without it. */
  onOpenChange: (open: boolean) => void;
  onSelect: (projectKey: string) => void;
}

/** The dialog «Выберите проект» for an action that needs a project when no project is open. */
export function SelectProjectDialog({
  organizationId,
  open,
  onOpenChange,
  onSelect,
}: SelectProjectDialogProps) {
  const { t } = useTranslation('projects');
  // The dialog has no trigger, so Radix gives the focus back to nothing on close.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const chosenRef = useRef(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-4 max-h-[calc(100dvh-2rem)] translate-y-0 overflow-y-auto sm:top-[20%] sm:max-w-md"
        // The focus is still where it was before the dialog.
        onOpenAutoFocus={() => {
          returnFocusRef.current = document.activeElement as HTMLElement | null;
          chosenRef.current = false;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // After a choice the next page places the focus itself.
          if (!chosenRef.current) returnFocusRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('select.title')}</DialogTitle>
          <DialogDescription className="sr-only">{t('select.description')}</DialogDescription>
        </DialogHeader>
        <ProjectPicker
          organizationId={organizationId}
          onSelect={(projectKey) => {
            chosenRef.current = true;
            onOpenChange(false);
            onSelect(projectKey);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
