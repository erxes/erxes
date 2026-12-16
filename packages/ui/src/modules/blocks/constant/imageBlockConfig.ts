import { createImageBlockConfig } from '@blocknote/core';
import type { ReactCustomBlockRenderProps } from '@blocknote/react';

/** Where an image sits: in the text, or at its left or right with the text wrapping beside it. */
const IMAGE_PLACEMENTS = ['inline', 'left', 'right'] as const;

/** How wide an image is: its placement's default, the text's full width, or `previewWidth` pixels. */
const IMAGE_SIZES = ['default', 'full', 'custom'] as const;

/** The shape an image is cropped to; `original` keeps its own. */
export const IMAGE_RATIOS = ['original', '1:1', '4:3', '3:4', '16:9', '9:16'] as const;

/** Whether a website watermarks the image; off is saved as `data-watermark="off"` on its `<img>`. */
export const WATERMARK_STATES = ['on', 'off'] as const;

export type ImagePlacement = (typeof IMAGE_PLACEMENTS)[number];

export type ImageSize = (typeof IMAGE_SIZES)[number];

export type ImageRatio = (typeof IMAGE_RATIOS)[number];

/** The width of a default-sized image, by its placement; never wider than the text. */
export const DEFAULT_IMAGE_WIDTH: Record<ImagePlacement, number> = {
  inline: 480,
  left: 300,
  right: 300,
};

/** A ratio as CSS's aspect-ratio; none for the image's own. */
export const IMAGE_RATIO_CSS: Record<ImageRatio, string | undefined> = {
  original: undefined,
  '1:1': '1 / 1',
  '4:3': '4 / 3',
  '3:4': '3 / 4',
  '16:9': '16 / 9',
  '9:16': '9 / 16',
};

/** Reads a stored value: one of `values`, or the first, the default, when it is none of them. */
const oneOf =
  <T extends string>(values: readonly [T, ...T[]]) =>
  (value?: string | null): T =>
    values.find((option) => option === value) ?? values[0];

export const getImagePlacement = oneOf(IMAGE_PLACEMENTS);
export const getImageSize = oneOf(IMAGE_SIZES);
export const getImageRatio = oneOf(IMAGE_RATIOS);
export const getWatermark = oneOf(WATERMARK_STATES);

/** An image's width as CSS: the whole text's width, or pixels. */
export const getImageWidth = (
  placement: ImagePlacement,
  size: ImageSize,
  previewWidth: number | undefined,
) => {
  if (size === 'full') return '100%';

  return `${size === 'custom' && previewWidth ? previewWidth : DEFAULT_IMAGE_WIDTH[placement]}px`;
};

const imageBlockConfig = createImageBlockConfig({});

export const customImageBlockConfig = {
  ...imageBlockConfig,
  propSchema: {
    ...imageBlockConfig.propSchema,
    placement: { default: IMAGE_PLACEMENTS[0], values: IMAGE_PLACEMENTS },
    size: { default: IMAGE_SIZES[0], values: IMAGE_SIZES },
    ratio: { default: IMAGE_RATIOS[0], values: IMAGE_RATIOS },
    watermark: { default: WATERMARK_STATES[0], values: WATERMARK_STATES },
  },
};

export type ImageRenderProps = ReactCustomBlockRenderProps<typeof customImageBlockConfig>;

export type ImageAlignment = ImageRenderProps['block']['props']['textAlignment'];

// The alignment saved on an image's figure (data-text-alignment); left, the editor's default, when absent.
export const getImageAlignment = (value?: string | null): ImageAlignment =>
  customImageBlockConfig.propSchema.textAlignment.values.find((alignment) => alignment === value) ??
  customImageBlockConfig.propSchema.textAlignment.default;
