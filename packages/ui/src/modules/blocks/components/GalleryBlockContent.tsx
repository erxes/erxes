import { useRef } from 'react';
import { AttachmentPreview } from 'erxes-ui/modules/attachments/attachment-media';
import type { GalleryRenderProps } from 'erxes-ui/modules/blocks/constant/galleryBlockConfig';
import { useEditorWatermark } from 'erxes-ui/modules/blocks/hooks/useEditorWatermark';
import { useGalleryUpload } from 'erxes-ui/modules/blocks/hooks/useGalleryUpload';
import {
  keyGalleryImages,
  moveGalleryImage,
  parseGalleryColumns,
  parseGalleryImages,
  parseGalleryLayout,
  type GalleryImage as GalleryImageValue,
  type GalleryImageText,
  type GalleryLayout,
} from 'erxes-ui/modules/blocks/utils/galleryImages';
import { imageAlt } from 'erxes-ui/modules/blocks/utils/imageAlt';
import {
  GalleryColumnPicker,
  GalleryNoUploadHandler,
  GalleryUploadButton,
  GalleryWatermarkSwitch,
} from './GalleryBlockParts';
import { GalleryLayoutPicker, GalleryView } from './GalleryLayouts';

// An empty caption is no caption, so the saved HTML has no empty figcaption; so is an empty alt.
const withText = (
  { url }: GalleryImageValue,
  { caption, alt }: GalleryImageText,
): GalleryImageValue => ({ url, ...(caption && { caption }), ...(alt && { alt }) });

// Upload and column controls under an editable gallery.
const GalleryEditBar = ({
  block,
  editor,
  isEmpty,
  columns,
  layout,
}: GalleryRenderProps & { isEmpty: boolean; columns: number; layout: GalleryLayout }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const watermarks = useEditorWatermark();

  const { uploading, upload } = useGalleryUpload({
    uploadFile: editor.uploadFile,
    onUploaded: (uploaded) => {
      // Read the block again: it may have changed while the files uploaded.
      const currentBlock = editor.getBlock(block.id);

      if (!currentBlock) return;

      editor.updateBlock(block, {
        props: {
          images: JSON.stringify([...parseGalleryImages(currentBlock.props.images), ...uploaded]),
        },
      });
    },
  });

  const handleFiles = async (files: FileList | null) => {
    await upload(files);

    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => void handleFiles(e.target.files)}
      />

      {editor.uploadFile ? (
        <GalleryUploadButton
          uploading={uploading}
          empty={isEmpty}
          onClick={() => inputRef.current?.click()}
        />
      ) : (
        isEmpty && <GalleryNoUploadHandler />
      )}

      {!isEmpty && (
        <GalleryLayoutPicker
          layout={layout}
          onChange={(next) => editor.updateBlock(block, { props: { layout: next } })}
        />
      )}

      {!isEmpty && layout === 'grid' && (
        <GalleryColumnPicker
          columns={columns}
          onChange={(n) => editor.updateBlock(block, { props: { columns: String(n) } })}
        />
      )}

      {!isEmpty && watermarks && (
        <GalleryWatermarkSwitch
          on={block.props.watermark === 'on'}
          onChange={(on) => editor.updateBlock(block, { props: { watermark: on ? 'on' : 'off' } })}
        />
      )}
    </div>
  );
};

export const GalleryBlockContent = (props: GalleryRenderProps) => {
  const { block, editor } = props;
  const keyedImages = keyGalleryImages(parseGalleryImages(block.props.images));
  const columns = parseGalleryColumns(block.props.columns);
  const layout = parseGalleryLayout(block.props.layout);
  const readonly = !editor.isEditable;
  const isEmpty = keyedImages.length === 0;
  const images = keyedImages.map(({ image }) => image);

  const save = (next: GalleryImageValue[]) =>
    editor.updateBlock(block, { props: { images: JSON.stringify(next) } });

  if (readonly && isEmpty) return null;

  return (
    <div className="w-full my-1 select-none" contentEditable={false}>
      {!isEmpty && (
        <AttachmentPreview
          images={images.map((image) => ({ url: image.url, name: imageAlt(image) }))}
          renderThumbnails={(openPreview) => (
            <GalleryView
              layout={layout}
              images={keyedImages}
              columns={columns}
              actions={{
                count: images.length,
                readonly,
                texts: images.map(({ caption = '', alt = '' }) => ({ caption, alt })),
                onZoom: openPreview,
                onMove: (index, by) => save(moveGalleryImage(images, index, by)),
                onText: (index, text) =>
                  save(images.map((image, at) => (at === index ? withText(image, text) : image))),
                onRemove: (index) => save(images.filter((_, at) => at !== index)),
              }}
            />
          )}
        />
      )}

      {!readonly && (
        <GalleryEditBar {...props} isEmpty={isEmpty} columns={columns} layout={layout} />
      )}
    </div>
  );
};
