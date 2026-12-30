import '@maily-to/core/style.css';
import { Editor } from '@maily-to/core';
import {
  blockquote,
  bulletList,
  button,
  clearLine,
  columns,
  divider,
  footer,
  hardBreak,
  heading1,
  heading2,
  heading3,
  image,
  inlineImage,
  orderedList,
  section,
  spacer,
  text,
} from '@maily-to/core/blocks';
import {
  ImageUploadExtension,
  SlashCommandExtension,
  VariableExtension,
} from '@maily-to/core/extensions';
import { useToast } from 'erxes-ui';
import {
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { uploadErrorMessage, uploadFile } from '~/lib/files';
import { editorDocument, type EmailField, type EmailNode } from './emailDocument';
import { EmailDarkInk } from './emailDarkInk';
import { EmailTableStyle, tableBlock } from './emailTable';
import { EmailTableToolbar } from './EmailTableToolbar';

/** Uploads a picture as a public file, which any mail client can show. */
const uploadPicture = async (file: File, onProgress: (fraction: number) => void) => {
  const { publicUrl } = await uploadFile(file, {
    public: true,
    onProgress: (percent) => onProgress(percent / 100),
  });

  if (!publicUrl) throw new Error('The picture has no public address');

  return publicUrl;
};

/** The editor's blocks, without raw HTML and repeated blocks, which core won't send. */
const BLOCKS = [
  text,
  heading1,
  heading2,
  heading3,
  bulletList,
  orderedList,
  blockquote,
  image,
  inlineImage,
  divider,
  spacer,
  section,
  columns,
  tableBlock,
  button,
  footer,
  hardBreak,
  clearLine,
];

const EMPTY = editorDocument({ type: 'doc' });

const toVariable = ({ id, label }: EmailField) => ({ id, label, isDefaultEditable: true });

export type EmailEditorHandle = {
  insertField: (field: EmailField, at?: Range | null) => void;
};

/** Built once: a new list each render would make the editor reconfigure. */
const useExtensions = (fields: EmailField[]) => {
  const { t } = useTranslation('broadcasts');
  const { toast } = useToast();
  const latest = useRef(fields);

  const [suggest] = useState(
    () =>
      ({ query }: { query: string }) =>
        latest.current
          .filter(({ id, label }) =>
            [id, label].some((word) => word.toLowerCase().includes(query.toLowerCase())),
          )
          .map(toVariable),
  );

  useLayoutEffect(() => {
    latest.current = fields;
  });

  const [extensions] = useState(() => [
    EmailTableStyle,
    EmailDarkInk,
    SlashCommandExtension.configure({
      commands: [{ title: t('blocks', 'Blocks'), commands: BLOCKS }],
    }),
    VariableExtension.configure({ isIdEditable: false, variables: suggest }),
    ImageUploadExtension.configure({
      onImageUpload: (file, { setProgress }) => uploadPicture(file, setProgress),
      onImageUploadError: (error, _file, { removeImage }) => {
        removeImage();
        toast({
          title: t('picture-failed', 'The picture couldn’t be uploaded'),
          description: uploadErrorMessage(error),
          variant: 'destructive',
        });
      },
    }),
  ]);

  return extensions;
};

/**
 * An email's message in the maily editor: "/" adds blocks and pictures, "{{" adds one of
 * `fields` with its fallback. Kept as the editor's document, which core renders and sends;
 * the editor follows `value` when it changes from outside.
 */
export const EmailEditor = ({
  ref,
  value,
  onChange,
  label,
  fields,
  disabled = false,
  children,
}: {
  ref?: Ref<EmailEditorHandle>;
  value: EmailNode | null;
  onChange: (content: EmailNode) => void;
  label: string;
  fields: EmailField[];
  disabled?: boolean;
  children?: ReactNode;
}) => {
  const root = useRef<Editor.Root.Handle>(null);
  const extensions = useExtensions(fields);

  useImperativeHandle(
    ref,
    () => ({
      insertField: (field, at) => {
        const editor = root.current?.getEditor();

        if (!editor) return;

        const place =
          at && editor.view.dom.contains(at.startContainer)
            ? editor.view.posAtDOM(at.startContainer, at.startOffset)
            : undefined;

        editor.chain().focus(place).insertVariable(toVariable(field)).run();
      },
    }),
    [],
  );

  return (
    /* In the app's theme; styles.css maps maily's colours to it in dark mode. */
    <div className="flex min-h-64 flex-col overflow-clip rounded-md bg-background px-4 py-3 text-sm text-foreground shadow-xs focus-within:shadow-focus *:data-mly-editor-root:grow [&_.ProseMirror]:min-h-48">
      <Editor.Root
        ref={root}
        content={value ? editorDocument(value) : EMPTY}
        editable={!disabled}
        extensions={extensions}
        immediatelyRender={false}
        editorProps={{
          attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': label },
        }}
        onUpdate={({ transaction }) => {
          const content = root.current?.getJSON();

          if (content && transaction.getMeta('addToHistory') !== false) onChange(content);
        }}
      >
        <Editor.Frame>
          <Editor.Content />
          <Editor.BubbleMenus />
          <Editor.DragContextHandle />
        </Editor.Frame>
        <EmailTableToolbar />
      </Editor.Root>
      {children}
    </div>
  );
};
