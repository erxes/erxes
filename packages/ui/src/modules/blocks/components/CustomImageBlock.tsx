import { createReactBlockSpec, useResolveUrl, useUploadLoading } from '@blocknote/react';
import { IconPhoto } from '@tabler/icons-react';
import type { FC } from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from 'erxes-ui/components/button';
import { cn } from 'erxes-ui/lib/utils';
import { Dialog } from 'erxes-ui/components/dialog';
import { Spinner } from 'erxes-ui/components/spinner';
import {
  customImageBlockConfig,
  getImageAlignment,
  type ImageRenderProps,
} from 'erxes-ui/modules/blocks/constant/imageBlockConfig';
import {
  DEFAULT_IMAGE_WIDTH,
  getImageWidth,
  IMAGE_RATIO_CSS,
  type ImagePlacement,
} from 'erxes-ui/modules/blocks/constant/imageProps';
import { useBlockEditorEditable } from 'erxes-ui/modules/blocks/hooks/useBlockEditorEditable';
import { useImageZoom } from 'erxes-ui/modules/blocks/hooks/useImageZoom';
import { imageAlt, ownAltOf } from 'erxes-ui/modules/blocks/utils/imageAlt';
import { parseImageElement } from 'erxes-ui/modules/blocks/utils/parseImageElement';
import { ImageExternalHtml } from './ImageExternalHtml';
import { MediaBlockWrapper } from './MediaBlockWrapper';

/** The image's own size in pixels, once it has loaded, shown in the editor only. */
const PixelSize = ({ width, height }: { width: number; height: number }) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });

  return (
    <span className="erxes-block-controls pointer-events-none absolute right-1 bottom-1 rounded-sm bg-background/70 px-1 text-2xs text-foreground opacity-70">
      {t('image-pixel-size', '{{width}} × {{height}} px', { width, height })}
    </span>
  );
};

/** The image full size, open while it is the zoomed one. */
const ImageLightbox = ({ block, src }: Pick<ImageRenderProps, 'block'> & { src: string }) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const { zoomed, zoom } = useImageZoom();

  return (
    <Dialog open={zoomed === block.id} onOpenChange={(open) => zoom(open ? block.id : undefined)}>
      <Dialog.Content variant="bare" className="w-auto max-w-lightbox" aria-describedby={undefined}>
        <Dialog.Title className="sr-only">
          {block.props.caption || block.props.name || t('image-preview', 'Image preview')}
        </Dialog.Title>
        <img
          src={src}
          alt={imageAlt(block.props)}
          className="max-h-lightbox max-w-lightbox rounded object-contain shadow-2xl"
        />
      </Dialog.Content>
    </Dialog>
  );
};

const CustomImagePreview: FC<Pick<ImageRenderProps, 'block' | 'editor'>> = ({ block, editor }) => {
  const { loadingState, downloadUrl } = useResolveUrl(block.props.url ?? '');
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const editable = useBlockEditorEditable(editor.isEditable);
  const { zoom } = useImageZoom();
  const [imgLoaded, setImgLoaded] = useState(false);
  const [natural, setNatural] = useState<{ url: string; width: number; height: number }>();

  const src = downloadUrl ?? block.props.url;
  const isResolving = loadingState === 'loading';
  const aspectRatio = IMAGE_RATIO_CSS[block.props.ratio];

  const image = (
    <img
      className={cn(
        'bn-visual-media block h-auto w-full max-w-full',
        // A ratio crops the image to its shape, as a website shows it.
        aspectRatio ? 'aspect-(--image-ratio) object-cover' : 'object-contain',
        editable && !imgLoaded && 'hidden',
      )}
      style={{ '--image-ratio': aspectRatio }}
      src={src}
      alt={imageAlt(block.props)}
      draggable={false}
      onLoad={(event) => {
        const { naturalWidth, naturalHeight } = event.currentTarget;

        setImgLoaded(true);
        setNatural({ url: block.props.url, width: naturalWidth, height: naturalHeight });

        // A picture narrower than its default width keeps its own instead of being stretched.
        if (
          editable &&
          block.props.size === 'default' &&
          naturalWidth > 0 &&
          naturalWidth < DEFAULT_IMAGE_WIDTH[block.props.placement]
        ) {
          editor.updateBlock(block, { props: { size: 'custom', previewWidth: naturalWidth } });
        }
      }}
      onError={() => setImgLoaded(true)}
    />
  );

  return (
    <div className="bn-visual-media-wrapper" contentEditable={false}>
      {(!imgLoaded || isResolving) && (
        <div className="flex min-h-24 w-full items-center justify-center">
          <Spinner size="sm" />
        </div>
      )}

      {!isResolving && src && (
        <>
          {/* Clicking an image in an editor selects it, and the toolbar offers Zoom among its
              options; where it can't be edited, the click zooms. */}
          {editable ? (
            image
          ) : (
            <Button
              variant="ghost"
              size="flush"
              aria-label={t('preview-image', 'Preview image')}
              className={cn('mx-auto w-full max-w-full', !imgLoaded && 'hidden')}
              onClick={() => zoom(block.id)}
            >
              {image}
            </Button>
          )}

          {editable && natural?.url === block.props.url && (
            <PixelSize width={natural.width} height={natural.height} />
          )}

          <ImageLightbox block={block} src={src} />
        </>
      )}
    </div>
  );
};

/**
 * Floats an image's block to its placement's side, so the blocks after it wrap beside it. The
 * float has to be on BlockNote's block element, outside what the block renders.
 */
const useFloatPlacement = (blockId: string, placement: ImagePlacement, width: string) => {
  useEffect(() => {
    const styleId = `erxes-img-float-${blockId}`;

    document.getElementById(styleId)?.remove();

    if (placement === 'inline') return;

    const margin = placement === 'left' ? 'margin-right:1.25em' : 'margin-left:1.25em';

    const styleEl = document.createElement('style');
    styleEl.id = styleId;
    // Above the blocks that wrap beside it, so a click on it selects it and not them.
    styleEl.textContent = `[data-id="${blockId}"]{float:${placement};max-width:${width};width:100%;${margin};margin-bottom:.75em;position:relative;z-index:1}`;
    document.head.appendChild(styleEl);

    return () => {
      document.getElementById(styleId)?.remove();
    };
  }, [blockId, placement, width]);
};

const CustomImageBlockContent: FC<ImageRenderProps> = (props) => {
  const loading = useUploadLoading(props.block.id);
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const { placement, size, previewWidth } = props.block.props;
  const width = getImageWidth(placement, size, previewWidth);

  useFloatPlacement(props.block.id, placement, width);

  if (loading) {
    return (
      <div className="bn-file-block-content-wrapper">
        <div className="bn-file-loading-preview flex items-center gap-2">
          <Spinner size="sm" />
          <span className="text-sm text-muted-foreground">{t('uploading', 'Uploading…')}</span>
        </div>
      </div>
    );
  }

  // Never wider than the text it sits in; BlockNote's block aligns it in its line.
  return (
    <MediaBlockWrapper
      block={props.block}
      width={`min(100%, ${width})`}
      buttonIcon={<IconPhoto size={24} />}
      onResize={(resized) =>
        props.editor.updateBlock(props.block, {
          props: { size: 'custom', previewWidth: resized },
        })
      }
    >
      <CustomImagePreview block={props.block} editor={props.editor} />
    </MediaBlockWrapper>
  );
};

export const customImageBlock = createReactBlockSpec(customImageBlockConfig, {
  meta: { fileBlockAccept: ['image/*'] },
  runsBefore: ['file'],
  render: CustomImageBlockContent,
  toExternalHTML: ImageExternalHtml,
  parse: (element) => {
    if (element instanceof HTMLImageElement) {
      return element.closest('figure')
        ? undefined
        : { ...parseImageElement(element, element), alt: ownAltOf(element) };
    }

    if (element.tagName === 'FIGURE') {
      const img = element.querySelector('img');

      if (!img) return undefined;

      const caption = element.querySelector('figcaption')?.textContent || undefined;

      return {
        ...parseImageElement(element, img),
        caption,
        alt: ownAltOf(img, caption),
        textAlignment: getImageAlignment(element.getAttribute('data-text-alignment')),
      };
    }

    return undefined;
  },
});
