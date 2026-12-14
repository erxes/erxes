import { CssSyntaxError, parse, type Root } from 'postcss';

/** At-rules that only lay out what the page has; `@import`, `@font-face` and the rest go. */
const AT_RULES = new Set([
  'media',
  'supports',
  'keyframes',
  '-webkit-keyframes',
  'page',
  'layer',
  'container',
]);

/** Properties that run code in old browsers. */
const PROPERTIES = new Set(['behavior', '-ms-behavior', '-moz-binding']);

/**
 * What loads or runs something, read after escapes are decoded: script addresses, IE's
 * `expression()`, and the image functions that fetch a bare string (`image-set("https://…")`).
 */
const ACTIVE =
  /expression\s*\(|javascript:|vbscript:|livescript:|@import|-moz-binding|(?:^|[^\w-])(?:-webkit-)?(?:image-set|image|cross-fade|src|element)\s*\(/i;

/** A picture written into the page: PNG, JPEG, GIF or WebP, never SVG (it can carry script). */
export const RASTER_DATA_URI = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]*$/i;

const replacement = (hex: string) => {
  const code = Number.parseInt(hex, 16);

  return code > 0 && code <= 0x10_ff_ff && (code < 0xd8_00 || code > 0xdf_ff)
    ? String.fromCodePoint(code)
    : '�';
};

/** The text as the browser reads it: comments out, line continuations joined, escapes decoded. */
const decoded = (css: string) =>
  css
    .replaceAll(/\/\*[\s\S]*?(?:\*\/|$)/g, '')
    .replaceAll(/\\\r?\n/g, '')
    .replaceAll(/\\([0-9a-f]{1,6})[ \t\n\r\f]?/gi, (_match, hex: string) => replacement(hex))
    .replaceAll(/\\([\s\S])/g, '$1');

/** Each `url(...)`'s address, quotes and spaces trimmed. */
const urlsIn = (text: string) =>
  Array.from(text.matchAll(/url\s*\(([^)]*)\)?/gi), ([, inner = '']) =>
    inner
      .trim()
      .replace(/^(['"])([\s\S]*)\1$/, '$2')
      .trim(),
  );

/** A url() may point into the page (`#gradient`) or hold a raster picture, nothing else. */
const isLocalUrl = (address: string) => /^#[\w-]+$/.test(address) || RASTER_DATA_URI.test(address);

/** Whether a property, value, selector or at-rule prelude loads nothing and runs nothing. */
export const isInertCss = (text: string) => {
  const plain = decoded(text);

  return !ACTIVE.test(plain) && urlsIn(plain).every(isLocalUrl);
};

/** Removes every rule, at-rule and declaration that could load or run something; returns how many went. */
const prune = (root: Root) => {
  let removed = 0;

  root.walk((node) => {
    const inert =
      node.type === 'comment' ||
      (node.type === 'decl' &&
        !PROPERTIES.has(decoded(node.prop).toLowerCase()) &&
        isInertCss(node.prop) &&
        isInertCss(node.value)) ||
      (node.type === 'rule' && isInertCss(node.selector)) ||
      (node.type === 'atrule' &&
        AT_RULES.has(decoded(node.name).toLowerCase()) &&
        isInertCss(node.params));

    if (node.type !== 'comment' && !inert) removed += 1;

    if (node.type === 'comment' || !inert) node.remove();
  });

  return removed;
};

/** CSS as text inside `<style>` or an attribute: no `<` (no `</style>`), as an escape instead. */
const written = (root: Root) => root.toString().replaceAll('<', '\\3c ');

const parsed = (css: string) => {
  try {
    return parse(css);
  } catch (error) {
    if (error instanceof CssSyntaxError) return null;

    throw error;
  }
};

/**
 * A `<style>` block with only inert rules: `@import`, outside `url()`s, `expression()`,
 * bindings and script addresses are cut. CSS that does not parse goes whole.
 */
export const cleanStylesheet = (css: string) => {
  const root = parsed(css);

  if (!root) return { css: '', removed: 1 };

  const removed = prune(root);

  return { css: written(root), removed };
};

/** A `style` attribute's declarations, cut as in `cleanStylesheet`; a rule or block in it drops it whole. */
export const cleanStyleAttribute = (css: string) => {
  const root = parsed(css);

  if (!root || root.nodes.some((node) => node.type !== 'decl' && node.type !== 'comment')) {
    return { css: '', removed: 1 };
  }

  const removed = prune(root);

  return { css: written(root).trim(), removed };
};
