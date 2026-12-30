import { IconRuler } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { ImageValueButton } from './ImageValueButton';
import { MIN_MEDIA_WIDTH } from './MediaBlockWrapper';

const MAX_IMAGE_WIDTH = 4000;

const widthSchema = z.coerce.number().int().min(MIN_MEDIA_WIDTH).max(MAX_IMAGE_WIDTH);

/** In the toolbar of a custom-sized image: its width in pixels, typed in a popover. */
export const ImageWidthButton = ({
  width,
  onChange,
}: {
  width: number;
  onChange: (width: number) => void;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });

  return (
    <ImageValueButton
      name="image-width"
      label={t('image-size.width', 'Width in pixels')}
      icon={<IconRuler size={16} />}
      text={t('image-size.pixels', '{{width}} px', { width })}
      value={String(width)}
      placeholder={t('image-size.range', 'Width in pixels, {{min}} to {{max}}', {
        min: MIN_MEDIA_WIDTH,
        max: MAX_IMAGE_WIDTH,
      })}
      unit="px"
      // A width out of range keeps the popover open with what was typed.
      onSubmit={(typed) => {
        const parsed = widthSchema.safeParse(typed);

        if (parsed.success) onChange(parsed.data);

        return parsed.success;
      }}
    />
  );
};
