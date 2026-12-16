import {
  getImagePlacement,
  getImageRatio,
  getImageSize,
  getWatermark,
} from 'erxes-ui/modules/blocks/constant/imageBlockConfig';

// HTML saved before placement and size were apart names one style for both: normal, wide,
// float-left or float-right, in data-image-style or an erxes-editor-image--* class.
const LEGACY_PLACEMENT: Record<string, string | undefined> = {
  'float-left': 'left',
  'float-right': 'right',
};

const LEGACY_SIZE: Record<string, string | undefined> = { wide: 'full' };

const legacyStyle = (element: Element) =>
  element.getAttribute('data-image-style') ??
  element
    .getAttribute('class')
    ?.match(/erxes-editor-image--(normal|wide|float-left|float-right)/)?.[1] ??
  '';

/**
 * An image block's props from saved HTML: `element` is its figure, or the image when it has none.
 * Its layout is in data-placement, data-size and data-ratio, and an image a website must not
 * watermark carries data-watermark="off".
 */
export const parseImageElement = (element: Element, img: HTMLImageElement) => {
  const style = legacyStyle(element);
  const savedSize = element.getAttribute('data-size');
  const width = img.width || undefined;

  return {
    url: img.src || undefined,
    previewWidth: width,
    placement: getImagePlacement(element.getAttribute('data-placement') ?? LEGACY_PLACEMENT[style]),
    // An older image names no size; its width is the one the editor fitted it to, or the one
    // dragged, so it keeps that width instead of the default's.
    size: savedSize || !width ? getImageSize(savedSize ?? LEGACY_SIZE[style]) : 'custom',
    ratio: getImageRatio(element.getAttribute('data-ratio')),
    watermark: getWatermark(img.getAttribute('data-watermark')),
  };
};

/**
 * An image block's props saved as blocks before placement and size were apart: `imageStyle` is
 * read as a placement and a size, and a fitted `previewWidth` as that custom width, as the HTML
 * of the time reads. Other props come back as they are.
 */
export const upgradeImageProps = (props: Record<string, unknown>) => {
  if (!('imageStyle' in props) || 'placement' in props) return props;

  const { imageStyle, ...rest } = props;
  const style = typeof imageStyle === 'string' ? imageStyle : '';
  const fitted = typeof rest.previewWidth === 'number' && rest.previewWidth > 0;

  return {
    ...rest,
    placement: getImagePlacement(LEGACY_PLACEMENT[style]),
    size: fitted ? 'custom' : getImageSize(LEGACY_SIZE[style]),
  };
};
