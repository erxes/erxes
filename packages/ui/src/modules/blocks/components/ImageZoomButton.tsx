import { useComponentsContext } from '@blocknote/react';
import { IconZoomIn } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useSelectedImage } from 'erxes-ui/modules/blocks/hooks/toolbar/useSelectedImage';
import { useImageZoom } from 'erxes-ui/modules/blocks/hooks/useImageZoom';

/** In the toolbar of a selected image: shows it full size. */
export const ImageZoomButton = () => {
  const Components = useComponentsContext();
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const { zoom } = useImageZoom();
  const { image } = useSelectedImage();

  if (!Components || !image) return null;

  const label = t('zoom-image', 'Zoom');

  return (
    <Components.FormattingToolbar.Button
      className="bn-button"
      label={label}
      mainTooltip={label}
      icon={<IconZoomIn size={16} />}
      onClick={() => zoom(image.id)}
    />
  );
};
