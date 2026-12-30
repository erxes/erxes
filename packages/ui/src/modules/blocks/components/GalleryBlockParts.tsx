import { useResolveUrl } from '@blocknote/react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { IconLayoutGrid, IconLoader2, IconPhoto, IconPlus } from '@tabler/icons-react';
import { cn } from 'erxes-ui/lib/utils';
import { Button } from 'erxes-ui/components/button';
import { Spinner } from 'erxes-ui/components/spinner';
import { Switch } from 'erxes-ui/components/switch';
import { ToggleGroup } from 'erxes-ui/components/toggle-group';
import type { GalleryImage as GalleryImageValue } from 'erxes-ui/modules/blocks/utils/galleryImages';
import { imageAlt } from 'erxes-ui/modules/blocks/utils/imageAlt';

const COLUMN_OPTIONS = [2, 3, 4] as const;

/** One image of a gallery, filling its box: cropped to it (`cover`) or shown whole (`contain`). */
export const GalleryImage = ({
  image,
  fit = 'cover',
}: {
  image: GalleryImageValue;
  fit?: 'cover' | 'contain';
}) => {
  const { loadingState, downloadUrl } = useResolveUrl(image.url);

  if (loadingState === 'loading') {
    return (
      <div className="flex size-full items-center justify-center">
        <Spinner size="sm" />
      </div>
    );
  }

  // The press lands on the button around it: the editor leaves a button's events to the
  // button, but takes an image's and selects the block, which closes the button's menu.
  return (
    <img
      src={downloadUrl ?? image.url}
      alt={imageAlt(image)}
      className={cn(
        'pointer-events-none block size-full',
        fit === 'cover' ? 'object-cover' : 'object-contain',
      )}
      draggable={false}
    />
  );
};

export const GalleryUploadButton = ({
  uploading,
  empty,
  onClick,
}: {
  uploading: boolean;
  empty: boolean;
  onClick: () => void;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  let label = t('add-more', 'Add more');
  let icon = <IconPlus size={15} />;

  if (uploading) {
    label = t('uploading', 'Uploading…');
    icon = <IconLoader2 size={15} className="animate-spin" />;
  } else if (empty) {
    label = t('add-images', 'Add images to gallery');
    icon = <IconPhoto size={15} />;
  }

  return (
    <Button
      variant="dashed"
      disabled={uploading}
      className="flex-1 h-9"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
    </Button>
  );
};

export const GalleryNoUploadHandler = () => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });

  return (
    <div className="flex flex-1 items-center justify-center gap-1.5 text-sm text-muted-foreground border border-dashed rounded-md px-3 py-2">
      <IconPhoto size={15} />
      <span>{t('no-upload', 'Uploading images is not available here')}</span>
    </div>
  );
};

/** Whether a website watermarks the gallery's images; shown where it watermarks them. */
export const GalleryWatermarkSwitch = ({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const id = useId();

  return (
    // In the editor BlockNote's colour variables replace the theme's; erxes-block-controls puts
    // them back for the switch.
    <div className="erxes-block-controls flex shrink-0 items-center gap-2">
      <Switch
        id={id}
        size="sm"
        checked={on}
        onCheckedChange={onChange}
        onMouseDown={(event) => event.preventDefault()}
      />
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {t('watermark', 'Watermark')}
      </label>
    </div>
  );
};

export const GalleryColumnPicker = ({
  columns,
  onChange,
}: {
  columns: number;
  onChange: (columns: number) => void;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });

  return (
    <div className="flex items-center gap-1 shrink-0">
      <IconLayoutGrid size={14} className="text-muted-foreground" />
      <ToggleGroup
        variant="outline"
        size="sm"
        value={[String(columns)]}
        onValueChange={([next]) => {
          if (next) onChange(Number(next));
        }}
      >
        {COLUMN_OPTIONS.map((n) => (
          <ToggleGroup.Item
            key={n}
            value={String(n)}
            aria-label={t('columns', '{{count}} columns', { count: n })}
            onMouseDown={(e) => e.preventDefault()}
          >
            {n}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup>
    </div>
  );
};
