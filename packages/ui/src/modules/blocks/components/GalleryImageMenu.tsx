import {
  IconArrowLeft,
  IconArrowRight,
  IconForms,
  IconTrash,
  IconZoomIn,
} from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from 'erxes-ui/components/button';
import { DropdownMenu } from 'erxes-ui/components/dropdown-menu';
import type { GalleryImageText } from 'erxes-ui/modules/blocks/utils/galleryImages';
import { GalleryTextDialog } from './GalleryTextDialog';

/** What a gallery's images can do, each by the image's place in the gallery. */
export type GalleryImageActions = {
  count: number;
  readonly: boolean;
  /** The caption and alt text of the image at each place. */
  texts: GalleryImageText[];
  onZoom: (index: number) => void;
  onMove: (index: number, by: number) => void;
  onText: (index: number, text: GalleryImageText) => void;
  onRemove: (index: number) => void;
};

/**
 * An image of a gallery as a button. In an editor it opens the image's options, Zoom among
 * them; where the gallery can't be edited it zooms.
 */
export const GalleryImageMenu = ({
  actions,
  index,
  className,
  children,
}: {
  actions: GalleryImageActions;
  index: number;
  className?: string;
  children: ReactNode;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const { count, readonly, texts, onZoom, onMove, onText, onRemove } = actions;
  const [editingText, setEditingText] = useState(false);

  if (readonly) {
    return (
      <Button
        variant="ghost"
        size="flush"
        aria-label={t('preview-image', 'Preview image')}
        className={className}
        onClick={() => onZoom(index)}
      >
        {children}
      </Button>
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenu.Trigger
          render={<Button variant="ghost" size="flush" className={className} />}
          aria-label={t('image-options', 'Image options')}
        >
          {children}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="start" className="min-w-48">
          <DropdownMenu.Item onClick={() => onZoom(index)}>
            <IconZoomIn />
            {t('zoom-image', 'Zoom')}
          </DropdownMenu.Item>
          <DropdownMenu.Item onClick={() => setEditingText(true)}>
            <IconForms />
            {t('edit-image-text', 'Caption and alt text')}
          </DropdownMenu.Item>
          <DropdownMenu.Item disabled={index === 0} onClick={() => onMove(index, -1)}>
            <IconArrowLeft />
            {t('move-image-back', 'Move back')}
          </DropdownMenu.Item>
          <DropdownMenu.Item disabled={index === count - 1} onClick={() => onMove(index, 1)}>
            <IconArrowRight />
            {t('move-image-forward', 'Move forward')}
          </DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item variant="destructive" onClick={() => onRemove(index)}>
            <IconTrash />
            {t('remove-image', 'Remove image')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
      <GalleryTextDialog
        open={editingText}
        text={texts[index] ?? { caption: '', alt: '' }}
        onOpenChange={setEditingText}
        onSave={(text) => onText(index, text)}
      />
    </>
  );
};
