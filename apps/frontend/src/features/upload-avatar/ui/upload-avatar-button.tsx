import { AVATAR_MAX_BYTES, AVATAR_MIME_TYPES } from '@takt/contracts';
import { Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/shared/ui/button';
import { AvatarCropDialog } from './avatar-crop-dialog';

const isAllowedType = (type: string) => (AVATAR_MIME_TYPES as readonly string[]).includes(type);

/** Picks an image, rejects a wrong type or size before anything opens, and then shows the crop dialog. */
export function UploadAvatarButton() {
  const { t } = useTranslation('profile');
  const inputRef = useRef<HTMLInputElement>(null);
  const [src, setSrc] = useState<string | null>(null);

  function onFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Cleared so that choosing the same file again fires the event again.
    event.target.value = '';
    if (!file) return;
    if (!isAllowedType(file.type) || file.size > AVATAR_MAX_BYTES) {
      toast.error(t('avatar.invalidFile'));
      return;
    }
    setSrc(URL.createObjectURL(file));
  }

  function closeDialog(uploaded: boolean) {
    if (src) URL.revokeObjectURL(src);
    setSrc(null);
    if (uploaded) toast.success(t('avatar.uploaded'));
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={AVATAR_MIME_TYPES.join(',')}
        data-testid="avatar-file-input"
        onChange={onFileChosen}
      />
      <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
        <Upload data-icon="inline-start" />
        {t('photo.upload')}
      </Button>
      {src && <AvatarCropDialog src={src} onClose={closeDialog} />}
    </>
  );
}
