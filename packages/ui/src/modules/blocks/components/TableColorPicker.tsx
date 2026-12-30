import { mapTableCell } from '@blocknote/core';
import { TableHandlesExtension } from '@blocknote/core/extensions';
import type { TableHandleMenuProps } from '@blocknote/react';
import {
  useBlockNoteEditor,
  useComponentsContext,
  useDictionary,
  useExtension,
  useExtensionState,
  usePortalElement,
} from '@blocknote/react';
import { COLOR_PROPS, type ColorProp } from 'erxes-ui/modules/blocks/constant/editorColors';
import { ColorMenuItems } from './ColorMenuItems';

/** The color every cell has; undefined when they differ. */
const sharedColor = ([first, ...rest]: string[]) =>
  rest.every((color) => color === first) ? first : undefined;

/** Text and background colors for the cells of one table row or column. */
export const TableColorPicker = ({ orientation }: TableHandleMenuProps) => {
  const editor = useBlockNoteEditor();
  const Components = useComponentsContext();
  const dictionary = useDictionary();
  const portalElement = usePortalElement();
  const tableHandles = useExtension(TableHandlesExtension);

  const { block, index } = useExtensionState(TableHandlesExtension, {
    selector: (state) => ({
      block: state?.block,
      index: orientation === 'row' ? state?.rowIndex : state?.colIndex,
    }),
  });

  if (!Components || !block || index === undefined) return null;

  const currentCells =
    orientation === 'row'
      ? tableHandles.getCellsAtRowHandle(block, index)
      : tableHandles.getCellsAtColumnHandle(block, index);

  if (currentCells.length === 0) return null;

  const cellProps = currentCells.map(({ cell }) => mapTableCell(cell).props);
  const selected = new Set(currentCells.map(({ row, col }) => `${row}:${col}`));

  const updateColor = (prop: ColorProp, color: string) => {
    const table = editor.getBlock(block.id);

    if (table?.type !== 'table') return;

    const rows = table.content.rows.map((row, rowIndex) => ({
      ...row,
      cells: row.cells.map((cell, colIndex) => {
        const tableCell = mapTableCell(cell);

        return selected.has(`${rowIndex}:${colIndex}`)
          ? { ...tableCell, props: { ...tableCell.props, [prop]: color } }
          : tableCell;
      }),
    }));

    editor.updateBlock(table, { content: { ...table.content, rows } });
    editor.setTextCursorPosition(table);
  };

  return (
    <Components.Generic.Menu.Root position="right" sub portalElement={portalElement}>
      <Components.Generic.Menu.Trigger sub>
        <Components.Generic.Menu.Item className="bn-menu-item" subTrigger>
          {dictionary.drag_handle.colors_menuitem}
        </Components.Generic.Menu.Item>
      </Components.Generic.Menu.Trigger>
      <Components.Generic.Menu.Dropdown sub className="bn-menu-dropdown bn-color-picker-dropdown">
        {COLOR_PROPS.map((prop) => (
          <ColorMenuItems
            key={prop}
            prop={prop}
            current={sharedColor(cellProps.map((props) => props[prop]))}
            onPick={updateColor}
          />
        ))}
      </Components.Generic.Menu.Dropdown>
    </Components.Generic.Menu.Root>
  );
};
