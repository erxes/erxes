import { useComponentsContext } from '@blocknote/react';
import {
  IconArrowsHorizontal,
  IconAspectRatio,
  IconDroplet,
  IconDropletOff,
  IconFloatLeft,
  IconFloatNone,
  IconFloatRight,
  IconPhoto,
  IconRuler,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import {
  DEFAULT_IMAGE_WIDTH,
  IMAGE_RATIOS,
  type ImagePlacement,
  type ImageRatio,
  type ImageSize,
} from 'erxes-ui/modules/blocks/constant/imageBlockConfig';
import { useSelectedImage } from 'erxes-ui/modules/blocks/hooks/toolbar/useSelectedImage';
import { useEditorWatermark } from 'erxes-ui/modules/blocks/hooks/useEditorWatermark';
import { ImageOptionMenu, type ImageOption } from './ImageOptionMenu';
import { ImageWidthButton } from './ImageWidthButton';

/** In the toolbar of a selected image: in the text, or at its left or right with the text beside it. */
export const ImagePlacementButton = () => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const { image, update } = useSelectedImage();

  if (!image) return null;

  const options: ImageOption<ImagePlacement>[] = [
    { value: 'inline', label: t('image-placement.inline', 'In the text'), Icon: IconFloatNone },
    { value: 'left', label: t('image-placement.left', 'Left'), Icon: IconFloatLeft },
    { value: 'right', label: t('image-placement.right', 'Right'), Icon: IconFloatRight },
  ];

  return (
    <ImageOptionMenu
      tooltip={t('image-placement.label', 'Placement')}
      value={image.props.placement}
      options={options}
      onSelect={(placement) => update({ placement })}
    />
  );
};

/** In the toolbar of a selected image: its default width, the text's full width, or a width typed in. */
export const ImageSizeButton = () => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const { image, update } = useSelectedImage();

  if (!image) return null;

  const { placement, size, previewWidth } = image.props;
  // A custom size starts from the width the image last had.
  const customWidth = previewWidth || DEFAULT_IMAGE_WIDTH[placement];

  const options: ImageOption<ImageSize>[] = [
    { value: 'default', label: t('image-size.default', 'Default'), Icon: IconPhoto },
    { value: 'full', label: t('image-size.full', 'Full width'), Icon: IconArrowsHorizontal },
    { value: 'custom', label: t('image-size.custom', 'Custom'), Icon: IconRuler },
  ];

  return (
    <>
      <ImageOptionMenu
        tooltip={t('image-size.label', 'Size')}
        value={size}
        options={options}
        onSelect={(next) =>
          update(next === 'custom' ? { size: next, previewWidth: customWidth } : { size: next })
        }
      />
      {size === 'custom' && (
        <ImageWidthButton
          width={customWidth}
          onChange={(width) => update({ previewWidth: width })}
        />
      )}
    </>
  );
};

/** In the toolbar of a selected image: the shape it is cropped to, or its own. */
export const ImageRatioButton = () => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const { image, update } = useSelectedImage();

  if (!image) return null;

  const { ratio } = image.props;

  const options: ImageOption<ImageRatio>[] = IMAGE_RATIOS.map((value) => ({
    value,
    label: value === 'original' ? t('image-ratio.original', 'Original') : value,
  }));

  return (
    <ImageOptionMenu
      tooltip={t('image-ratio.label', 'Ratio')}
      icon={<IconAspectRatio size={16} />}
      text={ratio === 'original' ? undefined : ratio}
      value={ratio}
      options={options}
      onSelect={(next) => update({ ratio: next })}
    />
  );
};

/** In the toolbar of a selected image, where the website watermarks images: whether this one gets it. */
export const ImageWatermarkButton = () => {
  const Components = useComponentsContext();
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const watermarks = useEditorWatermark();
  const { image, update } = useSelectedImage();

  if (!Components || !watermarks || !image) return null;

  const on = image.props.watermark === 'on';

  return (
    <Components.FormattingToolbar.Button
      className="bn-button"
      label={t('watermark', 'Watermark')}
      mainTooltip={on ? t('watermark-on', 'Watermark on') : t('watermark-off', 'Watermark off')}
      icon={on ? <IconDroplet size={16} /> : <IconDropletOff size={16} />}
      isSelected={on}
      onClick={() => update({ watermark: on ? 'off' : 'on' })}
    />
  );
};
