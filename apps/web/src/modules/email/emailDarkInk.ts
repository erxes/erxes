import { Extension } from '@tiptap/core';
import type { Mark, Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { darkSurfaceColor, styleColors, surfaceFromColor } from './emailColors';

type Surface = 'canvas' | 'light' | 'dark' | 'painted';

const DEFAULT_LIGHT_INK = '#111827';
const DEFAULT_HIGHLIGHT_BG = '#fef08a';
const DARK_INK_KEY = new PluginKey<DecorationSet>('emailDarkInk');

const stringAttr = (attrs: Record<string, unknown>, key: string) =>
  typeof attrs[key] === 'string' && attrs[key].trim() ? attrs[key] : null;

const markColors = (marks: readonly Mark[]) => {
  let color: string | null = null;
  let background: string | null = null;

  for (const mark of marks) {
    const fromStyle = styleColors(mark.attrs.style);

    if (fromStyle.color) color = fromStyle.color;

    if (fromStyle.background) background = fromStyle.background;

    if (mark.type.name === 'textStyle') {
      color = stringAttr(mark.attrs, 'color') ?? color;
      background = stringAttr(mark.attrs, 'backgroundColor') ?? background;
    }

    if (mark.type.name === 'highlight') {
      background = stringAttr(mark.attrs, 'color') ?? DEFAULT_HIGHLIGHT_BG;
    }
  }

  return { color, background };
};

const collectDecorations = (
  node: ProseMirrorNode,
  pos: number,
  surface: Surface,
  adaptedInk: string | null,
  decorations: Decoration[],
) => {
  if (node.isText) {
    const { color, background } = markColors(node.marks);
    const leafSurface = surfaceFromColor(background) ?? surface;
    const adapted = leafSurface === 'canvas' ? darkSurfaceColor(color) : null;

    if (adapted) {
      decorations.push(
        Decoration.inline(pos, pos + node.nodeSize, {
          'data-mly-dark-ink': '',
          style: `--mly-dark-ink: ${adapted}`,
        }),
      );
    } else if (!color && surface === 'canvas' && leafSurface === 'light') {
      decorations.push(
        Decoration.inline(pos, pos + node.nodeSize, {
          'data-mly-light-surface': '',
          style: `--mly-light-ink: ${adaptedInk ?? DEFAULT_LIGHT_INK}`,
        }),
      );
    }

    return;
  }

  const { color, background } = styleColors(node.attrs.style);
  const bg = background ?? stringAttr(node.attrs, 'backgroundColor');

  const nextSurface: Surface =
    node.type.name === 'button' ? 'painted' : (surfaceFromColor(bg) ?? surface);

  let nextInk = adaptedInk;

  if (pos >= 0) {
    const adapted = nextSurface === 'canvas' ? darkSurfaceColor(color) : null;

    if (adapted) {
      decorations.push(
        Decoration.node(pos, pos + node.nodeSize, {
          'data-mly-dark-ink': '',
          style: `--mly-dark-ink: ${adapted}`,
        }),
      );
      nextInk = color;
    } else if (color) {
      nextInk = null;
    } else if (surface === 'canvas' && nextSurface === 'light') {
      decorations.push(
        Decoration.node(pos, pos + node.nodeSize, {
          'data-mly-light-surface': '',
          style: `--mly-light-ink: ${adaptedInk ?? DEFAULT_LIGHT_INK}`,
        }),
      );
      nextInk = null;
    }
  }

  let offset = pos + 1;

  node.forEach((child) => {
    collectDecorations(child, offset, nextSurface, nextInk, decorations);
    offset += child.nodeSize;
  });
};

const buildDecorations = (doc: ProseMirrorNode) => {
  const decorations: Decoration[] = [];

  collectDecorations(doc, -1, 'canvas', null, decorations);

  return DecorationSet.create(doc, decorations);
};

/**
 * Keeps dark inline text colors (pasted from light-mode sources or templates) readable on the
 * editor's dark canvas without mutating the stored email document or altering painted light cells.
 */
export const EmailDarkInk = Extension.create({
  name: 'emailDarkInk',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: DARK_INK_KEY,
        state: {
          init: (_config, state) => buildDecorations(state.doc),
          apply: (tr, current) => (tr.docChanged ? buildDecorations(tr.doc) : current),
        },
        props: {
          decorations(state) {
            return DARK_INK_KEY.getState(state);
          },
        },
      }),
    ];
  },
});

const adaptElement = (element: Element, surface: Surface, adaptedInk: string | null) => {
  const tag = element.tagName.toLowerCase();

  if (tag === 'style' || tag === 'script' || element.hasAttribute('data-footer')) return;

  const fromStyle = styleColors(element.getAttribute('style'));

  const background =
    fromStyle.background ??
    element.getAttribute('bgcolor') ??
    (tag === 'mark' ? DEFAULT_HIGHLIGHT_BG : null);

  const color = fromStyle.color ?? (tag === 'font' ? element.getAttribute('color') : null);
  const nextSurface: Surface = surfaceFromColor(background) ?? surface;

  let nextInk = adaptedInk;
  const adapted = nextSurface === 'canvas' ? darkSurfaceColor(color) : null;

  if (adapted) {
    element.setAttribute('data-mly-dark-ink', '');

    if (element instanceof HTMLElement) element.style.setProperty('--mly-dark-ink', adapted);
    nextInk = color;
  } else if (color) {
    nextInk = null;
  } else if (surface === 'canvas' && nextSurface === 'light') {
    element.setAttribute('data-mly-light-surface', '');

    if (element instanceof HTMLElement) {
      element.style.setProperty('--mly-light-ink', adaptedInk ?? DEFAULT_LIGHT_INK);
    }

    nextInk = null;
  }

  for (const child of element.children) adaptElement(child, nextSurface, nextInk);
};

/** Marks dark inline colors in sanitized preview HTML so dark-mode CSS can lift them safely. */
export const adaptHtmlFragmentForDark = (fragment: DocumentFragment) => {
  for (const child of fragment.children) adaptElement(child, 'canvas', null);
};
