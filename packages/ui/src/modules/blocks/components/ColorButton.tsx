import {
  useBlockNoteEditor,
  useComponentsContext,
  useDictionary,
  useEditorState,
  usePortalElement,
} from '@blocknote/react';
import { COLOR_PROPS, type ColorProp } from 'erxes-ui/modules/blocks/constant/editorColors';
import { clearColors, selectedColor } from 'erxes-ui/modules/blocks/utils/selectedColors';
import { ColorIcon, ColorMenuItems } from './ColorMenuItems';

/**
 * The colors of the selected text. BlockNote's own button knows only the letters' color; this one
 * also shows, and its Auto also clears, the color of the blocks and table cells around them.
 */
export const ColorButton = () => {
  const editor = useBlockNoteEditor();
  const Components = useComponentsContext();
  const portalElement = usePortalElement();
  const { tooltip } = useDictionary().formatting_toolbar.colors;

  const colors = useEditorState({
    editor,
    selector: () => {
      const blocks = editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block];

      // An image or a file has no text to color.
      if (!blocks.some((block) => block.content !== undefined)) return null;

      return {
        textColor: selectedColor(editor.prosemirrorState, 'textColor'),
        backgroundColor: selectedColor(editor.prosemirrorState, 'backgroundColor'),
      };
    },
  });

  if (!Components || !colors) return null;

  const setColor = (prop: ColorProp, color: string) => {
    if (color === 'default') {
      editor.transact((tr) => clearColors(tr, prop));
    } else {
      editor.addStyles({ [prop]: color });
    }

    editor.focus();
  };

  return (
    <Components.Generic.Menu.Root portalElement={portalElement}>
      <Components.Generic.Menu.Trigger>
        <Components.FormattingToolbar.Button
          className="bn-button"
          data-test="colors"
          label={tooltip}
          mainTooltip={tooltip}
          icon={<ColorIcon {...colors} />}
        />
      </Components.Generic.Menu.Trigger>
      <Components.Generic.Menu.Dropdown className="bn-menu-dropdown bn-color-picker-dropdown">
        {COLOR_PROPS.map((prop) => (
          <ColorMenuItems key={prop} prop={prop} current={colors[prop]} onPick={setColor} />
        ))}
      </Components.Generic.Menu.Dropdown>
    </Components.Generic.Menu.Root>
  );
};
