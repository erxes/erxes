import { useBlockNoteEditor, useComponentsContext, useSelectedBlocks } from '@blocknote/react';
import { IconZoomIn } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useImageZoom } from 'erxes-ui/modules/blocks/hooks/useImageZoom';
import type { IBlockEditor } from 'erxes-ui/modules/blocks/types/TextEditor';

/** In the toolbar of a selected image: shows it full size. */
export const ImageZoomButton = () => {
  const editor = useBlockNoteEditor<
    IBlockEditor['schema']['blockSchema'],
    IBlockEditor['schema']['inlineContentSchema'],
    IBlockEditor['schema']['styleSchema']
  >();

  const Components = useComponentsContext();
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const { zoom } = useImageZoom();
  const selectedBlocks = useSelectedBlocks(editor);
  const [block] = selectedBlocks;

  if (!Components || selectedBlocks.length !== 1 || block?.type !== 'image' || !block.props.url) {
    return null;
  }

  const label = t('zoom-image', 'Zoom');

  return (
    <Components.FormattingToolbar.Button
      className="bn-button"
      label={label}
      mainTooltip={label}
      icon={<IconZoomIn size={16} />}
      onClick={() => zoom(block.id)}
    />
  );
};
