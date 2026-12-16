import type { ReactCustomBlockRenderProps } from '@blocknote/react';
import { WATERMARK_STATES } from 'erxes-ui/modules/blocks/constant/imageBlockConfig';

export const galleryBlockConfig = {
  type: 'gallery' as const,
  propSchema: {
    // JSON array of { url, caption? }; see utils/galleryImages.
    images: {
      default: '[]' as string,
    },
    columns: {
      default: '3' as string,
    },
    // How the images are laid out; see GALLERY_LAYOUTS.
    layout: {
      default: 'grid' as string,
    },
    // Whether a website watermarks the images; see WATERMARK_STATES.
    watermark: {
      default: WATERMARK_STATES[0],
      values: WATERMARK_STATES,
    },
  },
  content: 'none' as const,
};

export type GalleryRenderProps = ReactCustomBlockRenderProps<typeof galleryBlockConfig>;
