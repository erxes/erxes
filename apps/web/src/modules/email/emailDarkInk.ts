import { Extension } from '@tiptap/core';
import type { Mark, Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { darkSurfaceColor, styleColors, surfaceFromColor } from './emailColors';

type Surface = 'canvas' | 'light' | 'dark' | 'painted';

type InkState = { kind: 'canvas' } | { kind: 'explicit' } | { kind: 'adapted'; original: string };

const DEFAULT_LIGHT_INK = '#111827';
const DEFAULT_HIGHLIGHT_BG = '#fef08a';
const DARK_INK_KEY = new PluginKey<DecorationSet>('emailDarkInk');
const INHERITED_COLOR_KEYWORDS = new Set(['inherit', 'currentcolor', 'unset']);

const stringAttr = (attrs: Record<string, unknown>, key: string) =>
  typeof attrs[key] === 'string' && attrs[key].trim() ? attrs[key] : null;

const explicitColor = (raw: string | null) =>
  raw && !INHERITED_COLOR_KEYWORDS.has(raw.trim().toLowerCase()) ? raw : null;

const restoredLightInk = (ink: InkState) =>
  ink.kind === 'canvas' ? DEFAULT_LIGHT_INK : ink.kind === 'adapted' ? ink.original : null;

const markColors = (marks: readonly Mark[]) => {
  let color: string | null = null;
  let background: string | null = null;

  for (const mark of marks) {
    const fromStyle = styleColors(mark.attrs.style);
    const styleColor = explicitColor(fromStyle.color);

    if (styleColor) color = styleColor;

    if (fromStyle.background) background = fromStyle.background;

    if (mark.type.name === 'textStyle') {
      color = explicitColor(stringAttr(mark.attrs, 'color')) ?? color;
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
  ink: InkState,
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
    } else if (!color && surface !== 'light' && leafSurface === 'light') {
      const restored = restoredLightInk(ink);

      if (restored) {
        decorations.push(
          Decoration.inline(pos, pos + node.nodeSize, {
            'data-mly-light-surface': '',
            style: `--mly-light-ink: ${restored}`,
          }),
        );
      }
    }

    return;
  }

  const fromStyle = styleColors(node.attrs.style);
  const color = explicitColor(fromStyle.color);
  const bg = fromStyle.background ?? stringAttr(node.attrs, 'backgroundColor');
  const classifiedBg = surfaceFromColor(bg);

  const nextSurface: Surface =
    node.type.name === 'button'
      ? bg && classifiedBg === null
        ? surface
        : 'painted'
      : (classifiedBg ?? surface);

  let nextInk = ink;

  if (pos >= 0) {
    const adapted = nextSurface === 'canvas' ? darkSurfaceColor(color) : null;

    if (adapted && color) {
      decorations.push(
        Decoration.node(pos, pos + node.nodeSize, {
          'data-mly-dark-ink': '',
          style: `--mly-dark-ink: ${adapted}`,
        }),
      );
      nextInk = { kind: 'adapted', original: color };
    } else if (color) {
      nextInk = { kind: 'explicit' };
    } else if (surface !== 'light' && nextSurface === 'light') {
      const restored = restoredLightInk(ink);

      if (restored) {
        decorations.push(
          Decoration.node(pos, pos + node.nodeSize, {
            'data-mly-light-surface': '',
            style: `--mly-light-ink: ${restored}`,
          }),
        );
        nextInk = { kind: 'explicit' };
      }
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

  collectDecorations(doc, -1, 'canvas', { kind: 'canvas' }, decorations);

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

const adaptElement = (element: Element, surface: Surface, ink: InkState) => {
  const tag = element.tagName.toLowerCase();

  if (tag === 'style' || tag === 'script' || element.hasAttribute('data-footer')) return;

  const fromStyle = styleColors(element.getAttribute('style'));

  const background =
    fromStyle.background ??
    element.getAttribute('bgcolor') ??
    (tag === 'mark' ? DEFAULT_HIGHLIGHT_BG : null);

  const color = explicitColor(
    fromStyle.color ?? (tag === 'font' ? element.getAttribute('color') : null),
  );

  const nextSurface: Surface = surfaceFromColor(background) ?? surface;

  let nextInk = ink;
  const adapted = nextSurface === 'canvas' ? darkSurfaceColor(color) : null;

  if (adapted && color) {
    element.setAttribute('data-mly-dark-ink', '');

    if (element instanceof HTMLElement) element.style.setProperty('--mly-dark-ink', adapted);
    nextInk = { kind: 'adapted', original: color };
  } else if (color) {
    nextInk = { kind: 'explicit' };
  } else if (surface !== 'light' && nextSurface === 'light') {
    const restored = restoredLightInk(ink);

    if (restored) {
      element.setAttribute('data-mly-light-surface', '');

      if (element instanceof HTMLElement) element.style.setProperty('--mly-light-ink', restored);
      nextInk = { kind: 'explicit' };
    }
  }

  for (const child of element.children) adaptElement(child, nextSurface, nextInk);
};

/** Marks dark inline colors in sanitized preview HTML so dark-mode CSS can lift them safely. */
export const adaptHtmlFragmentForDark = (fragment: DocumentFragment) => {
  for (const child of fragment.children) adaptElement(child, 'canvas', { kind: 'canvas' });
};
