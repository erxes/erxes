import type { Node, ResolvedPos } from '@tiptap/pm/model';
import type { Selection, Transaction } from '@tiptap/pm/state';
import type { ColorProp } from '../constant/editorColors';

/** Runs `visit` on each node the selection touches; a table selection has a range per cell. */
const eachSelected = (
  { doc, selection }: { doc: Node; selection: Selection },
  visit: (node: Node, position: number) => void,
) => {
  for (const { $from, $to } of selection.ranges) doc.nodesBetween($from.pos, $to.pos, visit);
};

/** The color of the block or table cell around a position. */
const colorAround = (position: ResolvedPos, prop: ColorProp) => {
  for (let { depth } = position; depth > 0; depth -= 1) {
    const color: unknown = position.node(depth).attrs[prop];

    if (typeof color === 'string' && color !== 'default') return color;
  }

  return 'default';
};

/**
 * The color all the selected text shows, set on its letters or on the block around them;
 * undefined when it shows several.
 */
export const selectedColor = (
  state: { doc: Node; selection: Selection },
  prop: ColorProp,
): string | undefined => {
  const colors = new Set<string>();

  eachSelected(state, (node, position) => {
    if (!node.isText) return;

    const own: unknown = node.marks.find((mark) => mark.type.name === prop)?.attrs['stringValue'];

    colors.add(typeof own === 'string' ? own : colorAround(state.doc.resolve(position), prop));
  });

  const [color = colorAround(state.selection.$from, prop)] = colors;

  return colors.size > 1 ? undefined : color;
};

/** Takes the color off the selected letters, and off the blocks and table cells around them. */
export const clearColors = (tr: Transaction, prop: ColorProp) => {
  const style = tr.doc.type.schema.marks[prop];

  if (style) {
    for (const { $from, $to } of tr.selection.ranges) tr.removeMark($from.pos, $to.pos, style);

    tr.removeStoredMark(style);
  }

  eachSelected(tr, (node, position) => {
    if (prop in node.attrs) tr.setNodeAttribute(position, prop, 'default');
  });
};
