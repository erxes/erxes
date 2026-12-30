import { IconPlus } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/button';
import { cn } from '../../lib/utils';
import { Editor } from '../blocks/components/LazyEditor';
import { editorText } from '../blocks/utils/parseBlocks';
import { usePanelExpanded } from './panelExpansion';
import { useSaveOnLeave } from './useSaveOnLeave';

interface PanelDescriptionFieldProps {
  label: string;
  value: string;
  scope: string;
  readonly?: boolean;
  /** Stores HTML instead of the editor's blocks. */
  isHTML?: boolean;
  onSave: (value: string) => void;
}

/** The folded height in px, `max-h-32`: the label and about four lines. */
const FOLDED_HEIGHT = 128;

/** Blocks and tags that show nothing without text; an image or a table counts as content. */
const TEXT_ONLY = new Set(['paragraph', 'text', 'p', 'br']);

const isBlank = (value: string) => {
  const parts = [...value.matchAll(/"type":\s*"([^"]+)"|<([a-z][\w-]*)/gi)];

  return !editorText(value) && parts.every(([, block, tag]) => TEXT_ONLY.has(block ?? tag ?? ''));
};

/** The label, then the editor. It saves when you leave it, never while typing. */
const DescriptionText = ({
  label,
  value,
  scope,
  readonly,
  isHTML,
  onSave,
}: PanelDescriptionFieldProps) => {
  const { containerRef, onChange } = useSaveOnLeave({ value, readonly, onSave });

  // The text starts under the label, as the panel's other values do: no drag handle needs the
  // editor's side room here (`/` still adds blocks), and the hover box reaches into the gutter.
  return (
    <div className="flex flex-col gap-1.5 pt-2 pb-3">
      <span className="text-sm font-semibold">{label}</span>
      <div ref={containerRef} className="-mx-2">
        <Editor
          initialContent={value}
          onChange={onChange}
          scope={scope}
          label={label}
          readonly={readonly}
          isHTML={isHTML}
          variant="ghost"
          sideMenu={false}
          className="h-auto min-h-20 pb-2 [&_.bn-editor]:px-2!"
        />
      </div>
    </div>
  );
};

/**
 * Focuses the editor when it shows, and again when its first render drops the focus: BlockNote
 * takes `contenteditable` off and puts it back once it has mounted. The next click ends it.
 */
const focusEditor = (container: HTMLElement) => {
  const focus = () => {
    if (document.activeElement !== document.body) return;

    container.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
  };

  const mounting = new MutationObserver(focus);
  const stop = () => mounting.disconnect();

  mounting.observe(container, {
    childList: true,
    subtree: true,
    attributeFilter: ['contenteditable'],
  });
  document.addEventListener('pointerdown', stop, { capture: true, once: true });
  focus();

  return () => {
    stop();
    document.removeEventListener('pointerdown', stop, true);
  };
};

/** About four lines of the description until it is opened or edited. */
const FoldedDescription = ({
  adding,
  ...field
}: PanelDescriptionFieldProps & { adding: boolean }) => {
  const { t } = useTranslation('ui', { keyPrefix: 'record' });
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);

  useEffect(() => {
    const content = ref.current;

    if (!content) return undefined;

    const resized = new ResizeObserver(() => setLong(content.offsetHeight > FOLDED_HEIGHT));

    resized.observe(content);

    return () => resized.disconnect();
  }, []);

  useEffect(() => (adding && ref.current ? focusEditor(ref.current) : undefined), [adding]);

  return (
    <div className="flex flex-col items-start">
      <div
        className={cn('w-full', !open && 'max-h-32 overflow-hidden')}
        onFocusCapture={() => setOpen(true)}
      >
        <div ref={ref}>
          <DescriptionText {...field} />
        </div>
      </div>
      {long && (
        <Button
          variant="ghost"
          tone="muted"
          aria-expanded={open}
          className="-ml-2 px-2 font-normal"
          onClick={() => setOpen(!open)}
        >
          {open ? t('show-less', 'Show less') : t('show-more', 'Show more')}
        </Button>
      )}
    </div>
  );
};

/**
 * A record's rich-text description, first on its Detail tab.
 * In the panel about four lines of it show until it is opened, and an empty one is one "Add
 * description" line, or nothing when it can't be edited, so the fields under it stay in view.
 * The record's own page shows all of it. It saves when you leave it, never while typing.
 */
export const PanelDescriptionField = (field: PanelDescriptionFieldProps) => {
  const { t } = useTranslation('ui', { keyPrefix: 'record' });
  const expanded = usePanelExpanded();
  const [adding, setAdding] = useState(false);
  // Read once: clearing the text while editing keeps the editor.
  const [blankAtOpen] = useState(() => isBlank(field.value));

  if (expanded) return <DescriptionText {...field} />;

  if (!blankAtOpen || adding || !isBlank(field.value)) {
    return <FoldedDescription {...field} adding={adding} />;
  }

  if (field.readonly) return null;

  return (
    <Button
      variant="ghost"
      tone="muted"
      className="-ml-2 my-1 w-fit self-start px-2 font-normal"
      onClick={() => setAdding(true)}
    >
      <IconPlus />
      <span className="inline-block first-letter:uppercase">
        {t('add-text', 'Add {{field}}', { field: field.label.toLowerCase() })}
      </span>
    </Button>
  );
};
