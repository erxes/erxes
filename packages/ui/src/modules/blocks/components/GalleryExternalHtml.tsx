import type { CSSProperties } from 'react';
import { readImage } from 'erxes-ui/utils/core';
import type { GalleryRenderProps } from 'erxes-ui/modules/blocks/constant/galleryBlockConfig';
import {
  keyGalleryImages,
  parseGalleryColumns,
  parseGalleryImages,
  parseGalleryLayout,
  type GalleryLayout,
} from 'erxes-ui/modules/blocks/utils/galleryImages';
import { imageAlt } from 'erxes-ui/modules/blocks/utils/imageAlt';

// Exported HTML is read without erxes-ui's stylesheet, so it carries its layout inline.
const GRID_IMAGE_STYLE: CSSProperties = {
  width: '100%',
  aspectRatio: '1 / 1',
  objectFit: 'cover',
  display: 'block',
};

const SLIDE_IMAGE_STYLE: CSSProperties = {
  width: '100%',
  aspectRatio: '16 / 9',
  objectFit: 'contain',
  display: 'block',
};

// A carousel is a strip that snaps to one image at a time, so it works with no script; a site
// that draws its own carousel, with or without thumbnails, reads data-layout. A slide's minimum
// width is 0 and its caption wraps anywhere, so a long caption never widens it past the strip.
const SLIDE_STYLE: CSSProperties = {
  margin: 0,
  flex: '0 0 100%',
  minWidth: 0,
  scrollSnapAlign: 'center',
};

const CAPTION_STYLE: CSSProperties = { overflowWrap: 'anywhere' };

const containerStyle = (layout: GalleryLayout, columns: number): CSSProperties =>
  layout === 'grid'
    ? { display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: '8px' }
    : { display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', gap: '8px' };

export const GalleryExternalHtml = ({ block }: GalleryRenderProps) => {
  const keyedImages = keyGalleryImages(parseGalleryImages(block.props.images));
  const columns = parseGalleryColumns(block.props.columns);
  const layout = parseGalleryLayout(block.props.layout);
  const imageStyle = layout === 'grid' ? GRID_IMAGE_STYLE : SLIDE_IMAGE_STYLE;
  const itemStyle = layout === 'grid' ? { margin: 0 } : SLIDE_STYLE;
  // A website skips watermarking each image the gallery turned it off for.
  const watermark = block.props.watermark === 'off' ? 'off' : undefined;

  return (
    <div
      className="erxes-editor-gallery"
      data-columns={String(columns)}
      data-layout={layout}
      style={keyedImages.length > 0 ? containerStyle(layout, columns) : { display: 'none' }}
    >
      {keyedImages.map(({ image, key }) =>
        image.caption || layout !== 'grid' ? (
          <figure key={key} style={itemStyle}>
            <img
              src={readImage(image.url)}
              alt={imageAlt(image)}
              style={imageStyle}
              data-watermark={watermark}
            />
            {image.caption && <figcaption style={CAPTION_STYLE}>{image.caption}</figcaption>}
          </figure>
        ) : (
          <img
            key={key}
            src={readImage(image.url)}
            alt={imageAlt(image)}
            style={imageStyle}
            data-watermark={watermark}
          />
        ),
      )}
    </div>
  );
};
