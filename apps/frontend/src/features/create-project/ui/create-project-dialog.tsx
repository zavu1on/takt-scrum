import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { CreateProjectForm } from './create-project-form';

interface CreateProjectDialogProps {
  organization: { id: string; slug: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The «Новый проект» dialog. After the creation it closes and opens the backlog of the new project. */
export function CreateProjectDialog({
  organization,
  open,
  onOpenChange,
}: CreateProjectDialogProps) {
  const { t } = useTranslation('projects');
  const navigate = useNavigate();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-120">
        <DialogHeader>
          <DialogTitle>{t('create.title')}</DialogTitle>
        </DialogHeader>
        <CreateProjectForm
          organizationId={organization.id}
          onCreated={(project) => {
            onOpenChange(false);
            void navigate(`/o/${organization.slug}/p/${project.key}/backlog`);
          }}
          onForbidden={() => onOpenChange(false)}
          secondaryAction={
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('create.cancel')}
            </Button>
          }
        />
      </DialogContent>
    </Dialog>
  );
}
