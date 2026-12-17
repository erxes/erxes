import type { DefaultReactSuggestionItem } from '@blocknote/react';
import type { BLOCK_SCHEMA } from 'erxes-ui/modules/blocks/constant/blockEditorSchema';

/** Suggestion items, or a function of the editor that returns them. */
type SuggestionItems =
  | DefaultReactSuggestionItem[]
  | ((editor: IBlockEditor) => DefaultReactSuggestionItem[]);

export interface BlockEditorProps {
  editor: IBlockEditor;
  onFocus?: () => void;
  onBlur?: () => void;
  onPaste?: (event: ClipboardEvent) => void;
  onChange?: () => void;
  additionalSlashMenuItems?: SuggestionItems;
  /** The people `@` lists; typing narrows them and picking one runs its `onItemClick`. No `@` menu without them. */
  mentionItems?: SuggestionItems;
  readonly?: boolean;
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  disabled?: boolean;
  variant?: 'default' | 'outline' | 'ghost';
  sideMenu?: boolean;
  formattingToolbar?: boolean;
  linkToolbar?: boolean;
  slashMenuOnTop?: boolean;
  /**
   * The website watermarks its images: each image and gallery gets a Watermark switch, on by
   * default. One turned off saves its `<img>` elements with `data-watermark="off"`.
   */
  watermark?: boolean;
}

export interface IEditorProps {
  onChange: (value: string) => void;
  initialContent?: string;
  scope?: string;
  isHTML?: boolean;
  /** What screen readers call the editor; in a `PanelFormRow`, its label does. */
  label?: string;
  /** Shown while it's empty, e.g. "Leave a comment…"; "Type '/' for commands..." without it. */
  placeholder?: string;
  uploadFile?: (file: File) => Promise<string>;
}

export type IBlockEditor = typeof BLOCK_SCHEMA.BlockNoteEditor;
