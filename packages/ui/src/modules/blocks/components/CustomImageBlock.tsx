import { createReactBlockSpec, useResolveUrl, useUploadLoading } from '@blocknote/react';
import { IconPhoto } from '@tabler/icons-react';
import type { FC, SyntheticEvent } from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from 'erxes-ui/components/button';
import { cn } from 'erxes-ui/lib/utils';
import { Dialog } from 'erxes-ui/components/dialog';
import { Spinner } from 'erxes-ui/components/spinner';
import {
  customImageBlockConfig,
  getImageAlignment,
  getImageStyle,
  IMAGE_STYLE_PRESETS,
  type ImageRenderProps,
  type ImageStyle,
} from 'erxes-ui/modules/blocks/constant/imageBlockConfig';
import { useBlockEditorEditable } from 'erxes-ui/modules/blocks/hooks/useBlockEditorEditable';
import { useImageZoom } from 'erxes-ui/modules/blocks/hooks/useImageZoom';
import { ImageExternalHtml } from './ImageExternalHtml';
import { MediaBlockWrapper } from './MediaBlockWrapper';

// The preview image is at most max-h-80 tall.
const MAX_IMAGE_HEIGHT = 320;

// A missing or zero size sets no limit.
const sizeLimit = (size: number | undefined) => (size !== undefined && size > 0 ? size : Infinity);

const getEditorMaxImageWidth = (
  editor: Pick<ImageRenderProps['editor'], 'domElement'>,
  imageStyle: ImageStyle,
  dimensions?: { width: number; height: number },
) =>
  Math.min(
    sizeLimit(editor.domElement?.firstElementChild?.clientWidth),
    IMAGE_STYLE_PRESETS[imageStyle].maxWidth,
    sizeLimit(dimensions?.width),
    dimensions?.height ? (dimensions.width / dimensions.height) * MAX_IMAGE_HEIGHT : Infinity,
  );

const getImageStyleFromElement = (element: HTMLElement): ImageStyle => {
  const explicitStyle =
    element.getAttribute('data-image-style') ||
    element
      .getAttribute('class')
      ?.match(/erxes-editor-image--(normal|wide|float-left|float-right)/)?.[1];

  return getImageStyle(explicitStyle);
};

const CustomImagePreview: FC<
  Pick<ImageRenderProps, 'block' | 'editor'> & {
    onImageLoad: (event: SyntheticEvent<HTMLImageElement>) => void;
  }
> = ({ block, editor, onImageLoad }) => {
  const { loadingState, downloadUrl } = useResolveUrl(block.props.url ?? '');
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const editable = useBlockEditorEditable(editor.isEditable);
  const { zoomed, zoom } = useImageZoom();
  const [imgLoaded, setImgLoaded] = useState(false);

  const src = downloadUrl ?? block.props.url;
  const isResolving = loadingState === 'loading';

  const handleImageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    setImgLoaded(true);
    onImageLoad(event);
  };

  const image = (
    <img
      className={cn(
        'bn-visual-media block h-auto max-h-80 w-full max-w-full object-contain',
        editable && !imgLoaded && 'hidden',
      )}
      src={src}
      alt={block.props.caption || block.props.name || ''}
      draggable={false}
      onLoad={handleImageLoad}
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

          <Dialog
            open={zoomed === block.id}
            onOpenChange={(open) => zoom(open ? block.id : undefined)}
          >
            <Dialog.Content
              variant="bare"
              className="w-auto max-w-lightbox"
              aria-describedby={undefined}
            >
              <Dialog.Title className="sr-only">
                {block.props.caption || block.props.name || t('image-preview', 'Image preview')}
              </Dialog.Title>
              <img
                src={src}
                alt={block.props.caption || block.props.name || ''}
                className="max-h-lightbox max-w-lightbox rounded object-contain shadow-2xl"
              />
            </Dialog.Content>
          </Dialog>
        </>
      )}
    </div>
  );
};

const CustomImageBlockContent: FC<ImageRenderProps> = (props) => {
  const loading = useUploadLoading(props.block.id);
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const imageStyle = getImageStyle(props.block.props.imageStyle);
  const previewWidth = props.block.props.previewWidth;

  const [imageDimensions, setImageDimensions] = useState<{
    url: string;
    width: number;
    height: number;
  }>();

  const maxWidth = getEditorMaxImageWidth(
    props.editor,
    imageStyle,
    imageDimensions?.url === props.block.props.url ? imageDimensions : undefined,
  );

  const handleImageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const dimensions = {
      url: props.block.props.url,
      width: event.currentTarget.naturalWidth,
      height: event.currentTarget.naturalHeight,
    };

    setImageDimensions(dimensions);

    if (!previewWidth && props.editor.isEditable) {
      props.editor.updateBlock(props.block, {
        props: {
          previewWidth: getEditorMaxImageWidth(props.editor, imageStyle, dimensions),
        },
      });
    }
  };

  useEffect(() => {
    const blockId = props.block.id;
    const styleId = `erxes-img-float-${blockId}`;

    document.getElementById(styleId)?.remove();

    if (imageStyle !== 'float-left' && imageStyle !== 'float-right') return;

    const floatWidth = Math.min(previewWidth || maxWidth, maxWidth);
    const dir = imageStyle === 'float-left' ? 'left' : 'right';
    const margin = imageStyle === 'float-left' ? 'margin-right:1.25em' : 'margin-left:1.25em';

    const styleEl = document.createElement('style');
    styleEl.id = styleId;
    styleEl.textContent = `[data-id="${blockId}"]{float:${dir};max-width:${floatWidth}px;width:100%;${margin};margin-bottom:.75em}`;
    document.head.appendChild(styleEl);

    return () => {
      document.getElementById(styleId)?.remove();
    };
  }, [props.block.id, imageStyle, previewWidth, maxWidth]);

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

  return (
    <div
      className="max-w-(--image-max-width) [&>.bn-file-block-content-wrapper]:max-w-full"
      style={{ '--image-max-width': `min(100%, ${maxWidth}px)` }}
    >
      <MediaBlockWrapper
        block={props.block}
        buttonIcon={<IconPhoto size={24} />}
        onResize={(width) =>
          props.editor.updateBlock(props.block, { props: { previewWidth: width } })
        }
      >
        <CustomImagePreview
          block={props.block}
          editor={props.editor}
          onImageLoad={handleImageLoad}
        />
      </MediaBlockWrapper>
    </div>
  );
};

export const customImageBlock = createReactBlockSpec(customImageBlockConfig, {
  meta: { fileBlockAccept: ['image/*'] },
  runsBefore: ['file'],
  render: CustomImageBlockContent,
  toExternalHTML: ImageExternalHtml,
  parse: (element) => {
    if (element instanceof HTMLImageElement) {
      if (element.closest('figure')) return undefined;

      const imageStyle = getImageStyleFromElement(element);

      return {
        url: element.src || undefined,
        previewWidth: element.width || IMAGE_STYLE_PRESETS[imageStyle].previewWidth || undefined,
        imageStyle,
      };
    }

    if (element.tagName === 'FIGURE') {
      const img = element.querySelector('img');

      if (!img) return undefined;

      const caption = element.querySelector('figcaption')?.textContent || undefined;
      const imageStyle = getImageStyleFromElement(element);

      return {
        url: img.src || undefined,
        caption,
        previewWidth: img.width || IMAGE_STYLE_PRESETS[imageStyle].previewWidth || undefined,
        imageStyle,
        textAlignment: getImageAlignment(element.getAttribute('data-text-alignment')),
      };
    }

    return undefined;
  },
});
