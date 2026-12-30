import { createReactBlockSpec } from '@blocknote/react';
import { galleryBlockConfig } from 'erxes-ui/modules/blocks/constant/galleryBlockConfig';
import { getWatermark } from 'erxes-ui/modules/blocks/constant/imageProps';
import { parseGalleryLayout, type GalleryImage } from 'erxes-ui/modules/blocks/utils/galleryImages';
import { ownAltOf } from 'erxes-ui/modules/blocks/utils/imageAlt';
import { GalleryBlockContent } from './GalleryBlockContent';
import { GalleryExternalHtml } from './GalleryExternalHtml';

// Reads back the HTML GalleryExternalHtml writes.
const parseGalleryElement = (element: HTMLElement) => {
  const images: GalleryImage[] = [];

  element.querySelectorAll('figure, img').forEach((el) => {
    if (el.tagName === 'FIGURE') {
      const img = el.querySelector('img');

      if (img?.src) {
        const caption = el.querySelector('figcaption')?.textContent ?? undefined;

        images.push({ url: img.src, caption, alt: ownAltOf(img, caption) });
      }
    } else if (el instanceof HTMLImageElement && !el.closest('figure') && el.src) {
      images.push({ url: el.src, alt: ownAltOf(el) });
    }
  });

  return {
    images: JSON.stringify(images),
    columns: element.getAttribute('data-columns') ?? '3',
    layout: parseGalleryLayout(element.getAttribute('data-layout')),
    // Off when the gallery's images say a website must not watermark them.
    watermark: getWatermark(
      element.querySelector('img[data-watermark="off"]')?.getAttribute('data-watermark'),
    ),
  };
};

export const galleryBlock = createReactBlockSpec(galleryBlockConfig, {
  render: GalleryBlockContent,
  toExternalHTML: GalleryExternalHtml,
  parse: (element) =>
    element.tagName === 'DIV' && element.classList.contains('erxes-editor-gallery')
      ? parseGalleryElement(element)
      : undefined,
});
