import { useBlockNoteEditor, useEditorState } from '@blocknote/react';
import type { ImageRenderProps } from 'erxes-ui/modules/blocks/constant/imageBlockConfig';
import type { IBlockEditor } from 'erxes-ui/modules/blocks/types/TextEditor';

/**
 * The image the toolbar acts on: the one selected block, when it is an image with a picture.
 * `update` changes its props and gives the editor its focus back.
 */
export const useSelectedImage = () => {
  const editor = useBlockNoteEditor<
    IBlockEditor['schema']['blockSchema'],
    IBlockEditor['schema']['inlineContentSchema'],
    IBlockEditor['schema']['styleSchema']
  >();

  // The selector reads the typed editor: the one BlockNote passes it is typed `any`.
  const image = useEditorState({
    editor,
    selector: () => {
      const selected = editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block];
      const [block] = selected;

      return selected.length === 1 && block?.type === 'image' && block.props.url
        ? block
        : undefined;
    },
  });

  const update = (props: Partial<ImageRenderProps['block']['props']>) => {
    if (!image) return;

    editor.updateBlock(image, { props });
    editor.focus();
  };

  return { image, update };
};
