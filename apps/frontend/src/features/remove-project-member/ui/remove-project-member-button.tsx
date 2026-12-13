import type { ProjectMemberResponse } from '@takt/contracts';
import { Loader2, UserMinus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { projectMemberErrorKey } from '@/entities/project';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { Button } from '@/shared/ui/button';
import { useRemoveProjectMember } from '../api/use-remove-project-member';

interface RemoveProjectMemberButtonProps {
  organizationId: string;
  projectKey: string;
  member: Pick<ProjectMemberResponse, 'membershipId' | 'userId' | 'name'>;
  /** `icon` fits a table row, `labeled` fits a card. */
  variant?: 'icon' | 'labeled';
}

/** The «Убрать из проекта» action of a member. It asks for a confirmation first. */
export function RemoveProjectMemberButton({
  organizationId,
  projectKey,
  member,
  variant = 'icon',
}: RemoveProjectMemberButtonProps) {
  const { t } = useTranslation('projects');
  const [open, setOpen] = useState(false);
  const remove = useRemoveProjectMember(organizationId, projectKey);

  async function onRemove() {
    try {
      await remove.mutateAsync({ membershipId: member.membershipId, userId: member.userId });
    } catch (error) {
      toast.error(t(projectMemberErrorKey(error) as 'members.errors.lastLead'));
    }
    setOpen(false);
  }

  return (
    <>
      {variant === 'icon' ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('members.remove.labelOf', { name: member.name })}
          title={t('members.remove.label')}
          onClick={() => setOpen(true)}
        >
          <UserMinus />
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t('members.remove.labelOf', { name: member.name })}
          onClick={() => setOpen(true)}
        >
          <UserMinus data-icon="inline-start" />
          {t('members.remove.label')}
        </Button>
      )}
      <AlertDialog open={open} onOpenChange={(next) => !remove.isPending && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('members.remove.title', { name: member.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t('members.remove.description')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t('members.remove.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(event) => {
                // The dialog stays open until the request ends, so the button can show the pending state.
                event.preventDefault();
                void onRemove();
              }}
            >
              {remove.isPending && <Loader2 data-icon="inline-start" className="animate-spin" />}
              {t('members.remove.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
