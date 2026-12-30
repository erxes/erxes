import { useBlockEditor } from '../hooks/useBlockEditor';
import { useEditorValue } from '../hooks/useEditorValue';
import { BlockEditor } from './BlockEditor';
import type { BlockEditorProps, IEditorProps } from '../types/TextEditor';
import { useFieldControl } from 'erxes-ui/components/field-control';
import { cn } from 'erxes-ui/lib/utils';
import { editorBlocks } from '../utils/editorBlocks';

export const Editor = ({
  onChange,
  initialContent,
  scope,
  className,
  isHTML = false,
  uploadFile,
  label,
  placeholder,
  variant = 'outline',
  ...props
}: Omit<BlockEditorProps, 'editor' | 'onChange'> & IEditorProps) => {
  const editor = useBlockEditor({
    initialContent: editorBlocks(initialContent ?? '') || undefined,
    uploadFile,
    label,
    placeholder,
    field: useFieldControl(),
  });

  const handleChange = useEditorValue({ editor, initialContent, isHTML, onChange });

  return (
    <BlockEditor
      variant={variant}
      className={cn(
        'grid min-w-0 w-full grid-cols-1 overflow-x-hidden overflow-y-auto min-h-28',
        className,
      )}
      {...props}
      editor={editor}
      onChange={handleChange}
    />
  );
};
