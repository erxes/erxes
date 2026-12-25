import { table as mailyTable } from '@maily-to/core/blocks';
import { StyleExtension } from '@maily-to/core/extensions';
import type { Command, EditorState } from '@tiptap/pm/state';
import { isInTable, selectedRect } from '@tiptap/pm/tables';
import type { Editor, Range } from '@tiptap/react';

const CELL = 'border: 1px solid #e5e7eb; padding: 8px 12px; text-align: left; vertical-align: top;';

/** Goes with every background: a mail app in dark mode turns text white, lost on a pale cell. */
const INK = 'color: #111827';

/** What a new table's parts look like: written on each, since mail clients drop style sheets. */
const LOOKS = {
  table: 'width: 100%; margin: 16px 0; border-collapse: collapse;',
  tableCell: CELL,
  tableHeader: `${CELL} background-color: #f9fafb; ${INK};`,
};

/**
 * Maily's styles, with a grid for the tables, rows and columns added here (maily's own have no
 * borders). A pasted table keeps its look: an email's layout is often a table without borders.
 */
export const EmailTableStyle = StyleExtension.extend({
  addGlobalAttributes() {
    const groups = this.parent?.() ?? [];
    const style = groups.find(({ types }) => types.includes('table'))?.attributes.style;

    return [
      ...groups,
      ...Object.entries(LOOKS).map(([type, look]) => ({
        types: [type],
        attributes: {
          style: {
            ...style,
            default: look,
            parseHTML: (element: HTMLElement): unknown => style?.parseHTML?.(element) ?? '',
          },
        },
      })),
    ];
  },
});

/** Maily's "/table", with a line under a table that ends the email: a place to go on writing. */
export const tableBlock = {
  title: mailyTable.title,
  description: mailyTable.description,
  icon: mailyTable.icon,
  searchTerms: mailyTable.searchTerms,
  command: (at: { editor: Editor; range: Range }) => {
    const { editor } = at;

    mailyTable.command?.(at);

    if (!isInTable(editor.state)) return;

    const { table, tableStart } = selectedRect(editor.state);
    const after = tableStart + table.content.size + 1;

    if (editor.state.doc.resolve(after).nodeAfter) return;

    editor.commands.insertContentAt(after, { type: 'paragraph' }, { updateSelection: false });
  },
};

/** How far a background reaches from the cell the cursor is in. */
export const BACKGROUND_SCOPES = ['cell', 'row', 'column', 'table'] as const;

export type BackgroundScope = (typeof BACKGROUND_SCOPES)[number];

/** A background color; a `background` with a picture in it isn't one, so painting keeps the picture. */
const BACKGROUND = /^background(?:-color)?\s*:(?!.*url\()\s*(.*)$/i;

/** A cell's style, one declaration each; a `;` inside `url(…)` doesn't end one. */
const declarations = (style: unknown) =>
  typeof style === 'string'
    ? style
        .split(/;(?![^()]*\))/)
        .map((part) => part.trim())
        .filter(Boolean)
    : [];

/**
 * A cell's style with another background, or none; the color stays hex, which Outlook reads. The
 * ink goes only with the background it came with: a cell's own text color stays.
 */
const withBackground = (style: unknown, color: string | null) =>
  [
    ...declarations(style).filter(
      (part, at, parts) =>
        !BACKGROUND.test(part) && !(part === INK && BACKGROUND.test(parts[at - 1] ?? '')),
    ),
    ...(color ? [`background-color: ${color}`, INK] : []),
  ].join('; ');

/** The background of the cell the cursor is in; null outside a table. */
export const cellBackground = (state: EditorState) => {
  if (!isInTable(state)) return null;

  const { map, table, left, top } = selectedRect(state);
  const cell = table.nodeAt(map.map[top * map.width + left] ?? 0);

  return (
    declarations(cell?.attrs.style)
      .map((part) => BACKGROUND.exec(part)?.[1])
      .find(Boolean) ?? ''
  );
};

/** Paints the cell the cursor is in, or its row, column or table; null takes the color off. */
export const setBackground =
  (color: string | null, scope: BackgroundScope): Command =>
  (state, dispatch) => {
    if (!isInTable(state)) return false;

    const { map, table, tableStart, left, right, top, bottom } = selectedRect(state);
    const allRows = scope === 'column' || scope === 'table';
    const allColumns = scope === 'row' || scope === 'table';

    // Not `cellsInRect`: that leaves out a merged cell reaching in from another row or column.
    const cells = new Set(
      map.map.filter((_, index) => {
        const row = Math.floor(index / map.width);
        const column = index % map.width;

        return (
          (allRows || (row >= top && row < bottom)) &&
          (allColumns || (column >= left && column < right))
        );
      }),
    );

    const { tr } = state;

    for (const at of cells) {
      const style: unknown = table.nodeAt(at)?.attrs.style;

      tr.setNodeAttribute(tableStart + at, 'style', withBackground(style, color));
    }

    dispatch?.(tr);

    return true;
  };
