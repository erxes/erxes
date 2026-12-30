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
import { IconMaximize, IconMinimize } from '@tabler/icons-react';
import { Button, cn, IconTip, useToast } from 'erxes-ui';
import {
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from 'react-i18next';
import { uploadErrorMessage, uploadFile } from '~/lib/files';
import { editorDocument, type EmailField, type EmailNode } from './emailDocument';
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

const NESTED_OVERLAY =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-mly-slash-command-list]';

const hasNestedOverlay = (self: HTMLDivElement | null) =>
  [...document.querySelectorAll(NESTED_OVERLAY)].some(
    (node) => node !== self && node.getClientRects().length > 0,
  );

const useEscapeCollapse = (
  expanded: boolean,
  container: RefObject<HTMLDivElement | null>,
  onCollapse: () => void,
) =>
  useHotkeys(
    'escape',
    (event) => {
      event.stopPropagation();
      onCollapse();
    },
    {
      enabled: expanded,
      preventDefault: true,
      enableOnFormTags: true,
      enableOnContentEditable: true,
      ignoreEventWhen: (event) => event.defaultPrevented || hasNestedOverlay(container.current),
    },
  );

const useEditorHandle = (
  ref: Ref<EmailEditorHandle> | undefined,
  root: RefObject<Editor.Root.Handle | null>,
) =>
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
    [root],
  );

const ExpandToggle = ({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) => {
  const { t } = useTranslation('broadcasts');

  const label = expanded
    ? t('collapse-editor', 'Collapse editor')
    : t('expand-editor', 'Expand editor');

  return (
    <IconTip label={label}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 shrink-0"
        aria-label={label}
        aria-expanded={expanded}
        onClick={onToggle}
      >
        {expanded ? <IconMinimize className="size-4" /> : <IconMaximize className="size-4" />}
      </Button>
    </IconTip>
  );
};

interface EmailEditorProps {
  ref?: Ref<EmailEditorHandle>;
  value: EmailNode | null;
  onChange: (content: EmailNode) => void;
  label: string;
  fields: EmailField[];
  disabled?: boolean;
  children?: ReactNode;
}

const EditorShell = ({
  label,
  expanded,
  onToggle,
  onCollapse,
  actions,
  children,
}: {
  label: string;
  expanded: boolean;
  onToggle: () => void;
  onCollapse: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) => {
  const container = useRef<HTMLDivElement>(null);

  useEscapeCollapse(expanded, container, onCollapse);

  return (
    <>
      {expanded && (
        <div className="fixed inset-0 z-40 bg-black/50" aria-hidden="true" onClick={onCollapse} />
      )}
      {/* In the app's theme; styles.css maps maily's colours to it in dark mode. */}
      <div
        ref={container}
        role={expanded ? 'dialog' : undefined}
        aria-modal={expanded || undefined}
        aria-label={expanded ? label : undefined}
        className={cn(
          'flex min-w-0 flex-col rounded-md bg-background text-sm text-foreground *:data-mly-editor-root:flex *:data-mly-editor-root:min-h-0 *:data-mly-editor-root:min-w-0 *:data-mly-editor-root:flex-1 *:data-mly-editor-root:flex-col',
          expanded
            ? 'fixed inset-4 z-40 border shadow-lg [&_.ProseMirror]:min-h-full'
            : 'min-h-64 px-4 py-3 shadow-xs focus-within:shadow-focus [&_.ProseMirror]:min-h-48',
        )}
      >
        {expanded && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2.5">
            <span className="truncate text-sm font-medium">{label}</span>
            <ExpandToggle expanded onToggle={onToggle} />
          </div>
        )}
        {children}
        {(actions || !expanded) && (
          <div
            className={cn(
              'flex shrink-0 items-center justify-end gap-1',
              expanded ? 'border-t px-4 py-2' : 'pt-1',
            )}
          >
            {actions}
            {!expanded && <ExpandToggle expanded={false} onToggle={onToggle} />}
          </div>
        )}
      </div>
    </>
  );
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
}: EmailEditorProps) => {
  const root = useRef<Editor.Root.Handle>(null);
  const extensions = useExtensions(fields);
  const [expanded, setExpanded] = useState(false);
  const collapse = useCallback(() => setExpanded(false), []);
  const toggle = useCallback(() => setExpanded((current) => !current), []);

  useEditorHandle(ref, root);

  return (
    <EditorShell
      label={label}
      expanded={expanded}
      onToggle={toggle}
      onCollapse={collapse}
      actions={children}
    >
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
        <Editor.Frame
          tabIndex={disabled ? 0 : undefined}
          className={cn(
            'min-w-0 flex-1 overflow-x-auto',
            expanded && 'min-h-0 overflow-y-auto px-6 py-4',
          )}
        >
          <Editor.Content />
          <Editor.BubbleMenus />
          <Editor.DragContextHandle />
        </Editor.Frame>
        <EmailTableToolbar />
      </Editor.Root>
    </EditorShell>
  );
};
