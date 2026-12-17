// BlockNote's styles and ours for its markup load with the editor's chunk, not with every page.
import '../editor.css';
import { BlockEditorEditableContext } from '../hooks/useBlockEditorEditable';
import { EditorWatermarkContext } from '../hooks/useEditorWatermark';
import { ImageZoomProvider } from '../hooks/useImageZoom';
import { useState } from 'react';
import { SuggestionMenuController, TableHandlesController } from '@blocknote/react';
import {
  keepSelectionOnToolbarClick,
  useBlockEditorKeys,
} from 'erxes-ui/modules/blocks/hooks/useBlockEditorKeys';
import type { BlockEditorProps } from 'erxes-ui/modules/blocks/types/TextEditor';
import { BlockNoteView } from '@blocknote/shadcn';
import { MentionMenu, SlashMenu } from 'erxes-ui/modules/blocks/components/SlashMenu';
import { TableHandleWithRemove } from 'erxes-ui/modules/blocks/components/TableHandleWithRemove';
import { Toolbar } from 'erxes-ui/modules/blocks/components/BlockToolbar';
import { cn } from 'erxes-ui/lib/utils';
import { cva } from 'class-variance-authority';
import { editorUIComponents } from 'erxes-ui/modules/blocks/constant/toolbar/editorUIComponents';
import {
  useMentionMenuItems,
  useSlashMenuItems,
} from 'erxes-ui/modules/blocks/hooks/useSlashMenuItems';
import { themeState } from 'erxes-ui/state/themeState';
import { useAtomValue } from 'jotai';

const blockEditorVariants = cva('erxes-blocknote transition', {
  variants: {
    variant: {
      // Bare text: the screen draws any box around it.
      default: '',
      // A field: the drop shadow of an input, its focus ring and its text size.
      outline: 'rounded-md pt-1 text-sm styled-scroll shadow-xs data-focused:shadow-focus',
      // A value in a side panel: no border until hovered or focused, the field's text size.
      ghost:
        'rounded-sm pt-1 text-sm styled-scroll hover:bg-accent focus-within:bg-background focus-within:shadow-focus',
    },
  },
  defaultVariants: { variant: 'default' },
});

/** The `/` menu, and the `@` menu when the caller lists people to mention; above the cursor when `onTop`. */
const SuggestionMenus = ({
  editor,
  additionalSlashMenuItems,
  mentionItems,
  onTop,
}: Pick<BlockEditorProps, 'editor' | 'additionalSlashMenuItems' | 'mentionItems'> & {
  onTop: boolean;
}) => {
  const getSlashMenuItems = useSlashMenuItems(editor, additionalSlashMenuItems);
  const getMentionMenuItems = useMentionMenuItems(editor, mentionItems);

  const floatingUIOptions = onTop
    ? { useFloatingOptions: { placement: 'top-start' as const } }
    : undefined;

  return (
    <>
      <SuggestionMenuController
        triggerCharacter="/"
        getItems={getSlashMenuItems}
        suggestionMenuComponent={SlashMenu}
        floatingUIOptions={floatingUIOptions}
      />
      {mentionItems && (
        <SuggestionMenuController
          triggerCharacter="@"
          getItems={getMentionMenuItems}
          suggestionMenuComponent={MentionMenu}
          floatingUIOptions={floatingUIOptions}
        />
      )}
    </>
  );
};

export const BlockEditor = ({
  editor,
  onFocus,
  onBlur,
  onChange,
  readonly,
  children,
  className,
  style,
  disabled,
  variant,
  sideMenu = true,
  formattingToolbar = true,
  linkToolbar = true,
  slashMenuOnTop = false,
  additionalSlashMenuItems,
  mentionItems,
  watermark = false,
}: BlockEditorProps) => {
  const theme = useAtomValue(themeState);
  const [focus, setFocus] = useState(false);
  const editable = !readonly && !disabled;

  const { onKeyDownCapture, onKeyUpCapture, clearMarksAfterDelete } = useBlockEditorKeys(
    editor,
    editable,
  );

  return (
    // BlockNote's caption and link popovers are small forms of their own. React passes their
    // submit on to a form around the editor, so Enter there would submit the page's form too.
    <div
      onSubmit={(event) => event.stopPropagation()}
      onKeyDownCapture={onKeyDownCapture}
      onKeyUpCapture={onKeyUpCapture}
      onMouseDownCapture={keepSelectionOnToolbarClick}
      data-focused={focus || undefined}
      className={cn(blockEditorVariants({ variant }), className)}
    >
      <BlockEditorEditableContext.Provider value={editable}>
        <EditorWatermarkContext.Provider value={watermark}>
          <ImageZoomProvider>
            <BlockNoteView
              theme={theme === 'system' ? undefined : theme}
              editor={editor}
              slashMenu={false}
              sideMenu={sideMenu}
              linkToolbar={linkToolbar}
              onFocus={() => {
                setFocus(true);
                onFocus?.();
              }}
              onBlur={() => {
                setFocus(false);
                onBlur?.();
              }}
              editable={editable}
              onChange={() => {
                clearMarksAfterDelete();
                onChange?.();
              }}
              comments={false}
              formattingToolbar={false}
              tableHandles={false}
              shadCNComponents={editorUIComponents}
              style={style}
            >
              <SuggestionMenus
                editor={editor}
                additionalSlashMenuItems={additionalSlashMenuItems}
                mentionItems={mentionItems}
                onTop={slashMenuOnTop}
              />
              {formattingToolbar && <Toolbar />}
              <TableHandlesController tableHandle={TableHandleWithRemove} />
              {children}
            </BlockNoteView>
          </ImageZoomProvider>
        </EditorWatermarkContext.Provider>
      </BlockEditorEditableContext.Provider>
    </div>
  );
};
