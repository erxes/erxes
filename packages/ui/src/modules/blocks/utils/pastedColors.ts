import { createExtension } from '@blocknote/core';
import { Fragment, type Node, Slice } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import { converter, parse } from 'culori';
import { COLOR_PROPS, EDITOR_COLORS } from '../constant/editorColors';

/** How much color black, white and the grays of common design systems, slate included, have at most. */
const NEUTRAL_CHROMA = 0.05;

const EDITOR_COLOR_NAMES = new Set<string>(EDITOR_COLORS);

const toOklch = converter('oklch');

/**
 * Whether a pasted color is a choice of the writer's, such as red. Black, white and gray are the
 * look of the page the text comes from, and can't be read on a page of the same color.
 */
const isChosen = (color: unknown) => {
  if (typeof color !== 'string') return false;

  if (EDITOR_COLOR_NAMES.has(color)) return true;

  const parsed = parse(color);

  return parsed !== undefined && parsed.alpha !== 0 && toOklch(parsed).c > NEUTRAL_CHROMA;
};

/** The node without its page's colors, on its letters, on itself and in what it holds. */
const cleanNode = (node: Node): Node => {
  const marks = node.marks.filter(
    (mark) =>
      !COLOR_PROPS.some((prop) => prop === mark.type.name) || isChosen(mark.attrs['stringValue']),
  );

  if (node.isText) return node.mark(marks);

  const attrs = { ...node.attrs };

  for (const prop of COLOR_PROPS) {
    if (prop in attrs && !isChosen(attrs[prop])) attrs[prop] = 'default';
  }

  return node.type.create(attrs, cleanFragment(node.content), marks);
};

const cleanFragment = (fragment: Fragment): Fragment =>
  Fragment.from(fragment.content.map(cleanNode));

/** Pasted and dropped text takes the editor's own color, unless its writer chose one. */
export const pastedColors = createExtension({
  key: 'pastedColors',
  prosemirrorPlugins: [
    new Plugin({
      props: {
        transformPasted: (slice) =>
          new Slice(cleanFragment(slice.content), slice.openStart, slice.openEnd),
      },
    }),
  ],
});
