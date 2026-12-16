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

  return {
    url: img.src || undefined,
    previewWidth: img.width || undefined,
    placement: getImagePlacement(element.getAttribute('data-placement') ?? LEGACY_PLACEMENT[style]),
    size: getImageSize(element.getAttribute('data-size') ?? LEGACY_SIZE[style]),
    ratio: getImageRatio(element.getAttribute('data-ratio')),
    watermark: getWatermark(img.getAttribute('data-watermark')),
  };
};
