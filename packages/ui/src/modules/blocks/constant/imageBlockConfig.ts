import { createImageBlockConfig } from '@blocknote/core';
import type { ReactCustomBlockRenderProps } from '@blocknote/react';
import {
  IMAGE_PLACEMENTS,
  IMAGE_RATIOS,
  IMAGE_SIZES,
  WATERMARK_STATES,
} from 'erxes-ui/modules/blocks/constant/imageProps';

const imageBlockConfig = createImageBlockConfig({});

export const customImageBlockConfig = {
  ...imageBlockConfig,
  propSchema: {
    ...imageBlockConfig.propSchema,
    /** What the image shows, in words; empty, its caption or its name stands in. */
    alt: { default: '' },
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
