import { IconAlt } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useSelectedImage } from 'erxes-ui/modules/blocks/hooks/toolbar/useSelectedImage';
import { ImageValueButton } from './ImageValueButton';

/** In the toolbar of a selected image: what it shows, in words, for readers who can't see it. */
export const ImageAltButton = () => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const { image, update } = useSelectedImage();

  if (!image) return null;

  const { alt } = image.props;

  return (
    <ImageValueButton
      name="image-alt"
      label={t('alt-text', 'Alt text')}
      icon={<IconAlt size={16} />}
      selected={Boolean(alt)}
      value={alt}
      placeholder={t('alt-placeholder', 'Describe the image')}
      onSubmit={(typed) => {
        update({ alt: typed.trim() });

        return true;
      }}
    />
  );
};
