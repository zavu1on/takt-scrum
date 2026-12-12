import { Loader2, Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import Cropper from 'react-easy-crop';
import { useTranslation } from 'react-i18next';
import { ApiRequestError } from '@/shared/api/http';
import { Alert, AlertDescription } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Slider } from '@/shared/ui/slider';
import { cropImage, type CropArea } from '../lib/crop-image';
import { useUploadAvatarMutation } from '../api/use-upload-avatar-mutation';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

interface AvatarCropDialogProps {
  /** Address of the chosen image. */
  src: string;
  /** Called when the dialog is cancelled or the photo is saved. */
  onClose: (uploaded: boolean) => void;
}

/** Lets the user move and zoom the photo inside a round frame, then uploads the visible square. */
export function AvatarCropDialog({ src, onClose }: AvatarCropDialogProps) {
  const { t } = useTranslation('profile');
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [area, setArea] = useState<CropArea | null>(null);
  const [errorKey, setErrorKey] = useState<
    'avatar.invalidImage' | 'avatar.tooLarge' | 'avatar.failed' | null
  >(null);
  const [cropping, setCropping] = useState(false);
  const { mutateAsync, isPending } = useUploadAvatarMutation();
  const busy = cropping || isPending;

  async function save() {
    setErrorKey(null);
    setCropping(true);
    try {
      const image = await cropImage(src, area);
      setCropping(false);
      await mutateAsync(image);
      onClose(true);
    } catch (error) {
      setCropping(false);
      const code = error instanceof ApiRequestError ? error.apiError.code : undefined;
      setErrorKey(
        code === 'AVATAR_INVALID_IMAGE'
          ? 'avatar.invalidImage'
          : code === 'AVATAR_TOO_LARGE'
            ? 'avatar.tooLarge'
            : 'avatar.failed',
      );
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose(false)}>
      <DialogContent
        showCloseButton={false}
        className="max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none sm:max-w-110"
      >
        <DialogHeader>
          <DialogTitle>{t('avatar.cropTitle')}</DialogTitle>
          <DialogDescription>{t('avatar.cropDescription')}</DialogDescription>
        </DialogHeader>
        <div className="relative h-72 w-full overflow-hidden rounded-lg bg-muted">
          <Cropper
            image={src}
            crop={crop}
            zoom={zoom}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            aspect={1}
            cropShape="round"
            showGrid={false}
            cropSize={{ width: 240, height: 240 }}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={(_, pixels) => setArea(pixels)}
          />
        </div>
        <div className="flex items-center gap-3">
          <Minus aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <Slider
            aria-label={t('avatar.zoom')}
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={[zoom]}
            onValueChange={([next]) => setZoom(next ?? MIN_ZOOM)}
          />
          <Plus aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </div>
        {errorKey && (
          <Alert variant="destructive" className="animate-in fade-in">
            <AlertDescription>{t(errorKey)}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={() => onClose(false)}>
            {t('avatar.cancel')}
          </Button>
          <Button type="button" disabled={busy} onClick={() => void save()}>
            {busy && <Loader2 data-icon="inline-start" className="animate-spin" />}
            {t('avatar.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
