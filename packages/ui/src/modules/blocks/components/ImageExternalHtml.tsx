import type { CSSProperties } from 'react';
import type {
  ImageAlignment,
  ImageRenderProps,
} from 'erxes-ui/modules/blocks/constant/imageBlockConfig';
import {
  getImageWidth,
  IMAGE_RATIO_CSS,
  type ImagePlacement,
} from 'erxes-ui/modules/blocks/constant/imageProps';
import { imageAlt } from 'erxes-ui/modules/blocks/utils/imageAlt';

// Where an image in the text sits in the line, as the editor shows it.
const ALIGNMENT_MARGIN: Record<ImageAlignment, string> = {
  left: '0 auto 0 0',
  center: '0 auto',
  right: '0 0 0 auto',
  justify: '0 auto 0 0',
};

// A floated image keeps a gap on the side the text wraps.
const FLOAT_STYLE: Record<Exclude<ImagePlacement, 'inline'>, CSSProperties> = {
  left: { float: 'left', marginRight: '1.25em', marginBottom: '0.5em' },
  right: { float: 'right', marginLeft: '1.25em', marginBottom: '0.5em' },
};

// Exported HTML is read without erxes-ui's stylesheet, so it carries its layout inline.
const getFigureStyle = (
  placement: ImagePlacement,
  textAlignment: ImageAlignment,
  width: string,
): CSSProperties => {
  const base: CSSProperties = { width: '100%', maxWidth: width };

  return placement === 'inline'
    ? { ...base, margin: ALIGNMENT_MARGIN[textAlignment] }
    : { ...base, ...FLOAT_STYLE[placement] };
};

/**
 * An image as a website gets it: a figure that names its placement, size and ratio, sized and
 * floated inline. A ratio crops the image to that shape.
 */
export const ImageExternalHtml = ({ block }: ImageRenderProps) => {
  const { url, caption, previewWidth, textAlignment, placement, size, ratio, watermark } =
    block.props;

  if (!url) return <p>Add image</p>;

  const aspectRatio = IMAGE_RATIO_CSS[ratio];

  return (
    <figure
      className="erxes-editor-image"
      data-placement={placement}
      data-size={size}
      data-ratio={ratio}
      data-text-alignment={textAlignment}
      style={getFigureStyle(placement, textAlignment, getImageWidth(placement, size, previewWidth))}
    >
      <img
        src={url}
        alt={imageAlt(block.props)}
        style={{
          width: '100%',
          height: 'auto',
          display: 'block',
          ...(aspectRatio ? { aspectRatio, objectFit: 'cover' } : {}),
        }}
        width={size === 'custom' ? previewWidth : undefined}
        data-watermark={watermark === 'off' ? 'off' : undefined}
      />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
};
