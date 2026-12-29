import { REFERENCE_PATTERN, REPORT_POLICY, REPORT_STYLE } from '@erxes/core-contract';
import type { LANGUAGES } from '@erxes/core-db/enums';
import { addHook, type Config, removeAllHooks, sanitize } from 'isomorphic-dompurify';
import { escapeHtml } from '~/modules/email/templates';
import { cleanStyleAttribute, cleanStylesheet, isInertCss, RASTER_DATA_URI } from './artifactCss';

const SVG = 'http://www.w3.org/2000/svg';

/** Why an element or attribute was cut, as the assistant and the member read it. */
const REASONS = {
  script: 'a <script> tag',
  frame: 'an embedded frame or object',
  form: 'a form control',
  head: 'a <link>, <meta> or <base> tag',
  active: 'an element that runs or plays something',
  handler: 'an event handler attribute',
  link: 'a link that is not http, https or mailto',
  resource: 'an outside resource',
  style: 'a style that loads or runs something',
} as const;

type Reason = (typeof REASONS)[keyof typeof REASONS];

const named = (reason: Reason, names: string[]) => names.map((name) => [name, reason] as const);

/** Elements cut with all they hold, and why. DOMPurify unwraps unknown tags with KEEP_CONTENT. */
const DROPPED = new Map<string, Reason>([
  ...named(REASONS.script, ['script']),
  ...named(REASONS.frame, ['iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal']),
  ...named(REASONS.form, [
    'form',
    'input',
    'button',
    'select',
    'textarea',
    'option',
    'optgroup',
    'datalist',
    'output',
    'keygen',
  ]),
  ...named(REASONS.head, ['base', 'meta', 'link']),
  ...named(REASONS.active, [
    'noscript',
    'template',
    'slot',
    'foreignobject',
    'animate',
    'animatemotion',
    'animatetransform',
    'animatecolor',
    'set',
    'handler',
    'listener',
    'discard',
    'audio',
    'video',
    'source',
    'track',
    'canvas',
    'dialog',
    'xmp',
    'plaintext',
    'noembed',
    'noframes',
  ]),
  ...named(REASONS.resource, ['image', 'feimage', 'picture']),
]);

/** Elements cut silently with all they hold (HTML title is handled separately so SVG title stays). */
const SILENTLY_DROPPED = ['math', 'param', 'menu'];

/** Legacy presentational tags unwrapped (keeping their text) rather than left as raw elements. */
const UNWRAPPED_TAGS = ['font', 'center'];

const FORBID_CONTENTS = [...DROPPED.keys(), ...SILENTLY_DROPPED];

/** Attributes that load, send or embed something: cut wherever they are. */
const RESOURCE_ATTRIBUTES = new Set([
  'src',
  'srcset',
  'srcdoc',
  'poster',
  'background',
  'lowsrc',
  'dynsrc',
  'ping',
  'codebase',
  'archive',
  'manifest',
  'data',
]);

const FORM_ATTRIBUTES = new Set(['action', 'formaction', 'form', 'method', 'formmethod']);

/** Names and text: never read as CSS. */
const TEXT_ATTRIBUTES = new Set(['class', 'id', 'title', 'lang', 'dir', 'role']);

/** Schemes a published link may open. */
const LINK_SCHEMES = new Set(['http:', 'https:', 'mailto:']);

const PURIFY_CONFIG: Config = {
  USE_PROFILES: { html: true, svg: true, svgFilters: false, mathMl: false },
  FORCE_BODY: true,
  KEEP_CONTENT: true,
  ADD_TAGS: ['style', 'use'],
  FORBID_TAGS: [...FORBID_CONTENTS, ...UNWRAPPED_TAGS],
  ADD_FORBID_CONTENTS: FORBID_CONTENTS,
  ALLOW_ARIA_ATTR: true,
  ALLOW_DATA_ATTR: true,
  ADD_DATA_URI_TAGS: ['img'],
};

/** As a browser reads an address: leading and trailing controls and spaces, and tabs and newlines inside, dropped. */
const addressOf = (value: string) => {
  const address = value.replaceAll(/[\t\n\r]/g, '');
  let start = 0;
  let end = address.length;

  while (start < end && address.charCodeAt(start) <= 0x20) start += 1;

  while (end > start && address.charCodeAt(end - 1) <= 0x20) end -= 1;

  return address.slice(start, end);
};

/** An `<a href>` that stays: a place in the page, or an http, https or mailto address. */
const linkOf = (value: string) => {
  const address = addressOf(value);

  if (/^#[\w.:-]*$/.test(address)) return { href: address, inPage: true };

  if (!URL.canParse(address)) return null;

  const url = new URL(address);

  return LINK_SCHEMES.has(url.protocol) ? { href: url.href, inPage: false } : null;
};

const sanitizeAddress = (
  removed: Set<Reason>,
  tag: string,
  svg: boolean,
  name: string,
  data: { attrValue: string; keepAttr: boolean },
) => {
  const address = addressOf(data.attrValue);

  if (name === 'src' && tag === 'img' && !svg && RASTER_DATA_URI.test(address)) return;

  if (name !== 'src' && tag === 'a') {
    const link = linkOf(data.attrValue);

    if (!link) {
      removed.add(REASONS.link);
      data.keepAttr = false;

      return;
    }

    data.attrValue = link.href;

    return;
  }

  if (name !== 'src' && tag === 'use' && svg && /^#[\w-]+$/.test(address)) return;

  removed.add(REASONS.resource);
  data.keepAttr = false;
};

interface DomNode {
  namespaceURI: string | null;
  textContent: string | null;
  parentNode: { removeChild: (child: unknown) => unknown } | null;
}

interface DomElement extends DomNode {
  tagName: string;
  getAttribute: (name: string) => string | null;
  setAttribute: (name: string, value: string) => void;
}

const isDomNode = (value: unknown): value is DomNode =>
  typeof value === 'object' && value !== null && 'parentNode' in value && 'textContent' in value;

const isDomElement = (value: unknown): value is DomElement =>
  isDomNode(value) &&
  'tagName' in value &&
  typeof value.tagName === 'string' &&
  'getAttribute' in value &&
  'setAttribute' in value;

const handleElement = (removed: Set<Reason>, node: unknown, tag: string) => {
  const reason = DROPPED.get(tag);

  if (reason) {
    removed.add(reason);

    return;
  }

  if (!isDomNode(node)) return;

  if ((tag === 'title' || tag === 'use') && node.namespaceURI !== SVG) {
    node.parentNode?.removeChild(node);

    return;
  }

  if (tag === 'style') {
    const sheet = cleanStylesheet(node.textContent ?? '');

    if (sheet.removed) removed.add(REASONS.style);

    node.textContent = sheet.css;
  }
};

const handleAttribute = (
  removed: Set<Reason>,
  node: unknown,
  data: { attrName: string; attrValue: string; keepAttr: boolean },
) => {
  if (!isDomElement(node)) return;

  const name = data.attrName.toLowerCase();
  const tag = node.tagName.toLowerCase();
  const svg = node.namespaceURI === SVG;

  if (tag === 'style' || name === 'target' || name === 'rel') {
    data.keepAttr = false;

    return;
  }

  if (name === 'style') {
    const style = cleanStyleAttribute(data.attrValue);

    if (style.removed) removed.add(REASONS.style);

    if (style.css) data.attrValue = style.css;
    else data.keepAttr = false;

    return;
  }

  if (name === 'href' || name.endsWith(':href') || name === 'src') {
    sanitizeAddress(removed, tag, svg, name, data);

    return;
  }

  if (name.startsWith('on')) {
    removed.add(REASONS.handler);
    data.keepAttr = false;

    return;
  }

  if (RESOURCE_ATTRIBUTES.has(name)) {
    removed.add(REASONS.resource);
    data.keepAttr = false;

    return;
  }

  if (FORM_ATTRIBUTES.has(name)) {
    removed.add(REASONS.form);
    data.keepAttr = false;

    return;
  }

  if (
    svg &&
    !TEXT_ATTRIBUTES.has(name) &&
    !name.startsWith('aria-') &&
    !name.startsWith('data-') &&
    !isInertCss(data.attrValue)
  ) {
    removed.add(REASONS.style);
    data.keepAttr = false;
  }
};

const finalizeAnchor = (node: unknown) => {
  if (!isDomElement(node) || node.tagName.toLowerCase() !== 'a') return;

  const href = node.getAttribute('href') ?? node.getAttribute('xlink:href');
  const link = href ? linkOf(href) : null;

  if (!link) return;

  if (link.inPage) {
    node.setAttribute('target', '_self');
  } else {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
};

const attachHooks = (removed: Set<Reason>) => {
  addHook('uponSanitizeElement', (node, data) => handleElement(removed, node, data.tagName));
  addHook('uponSanitizeAttribute', (node, data) => handleAttribute(removed, node, data));
  addHook('afterSanitizeAttributes', finalizeAnchor);
};

/** One pass: sanitize through DOMPurify (HTML5 + SVG profiles) with CSS and link hooks. */
const cleanOnce = (html: string) => {
  const removed = new Set<Reason>();

  attachHooks(removed);

  try {
    return { html: sanitize(html, PURIFY_CONFIG), removed: [...removed] };
  } finally {
    removeAllHooks();
  }
};

/**
 * A report's HTML with only static content left: DOMPurify's HTML and SVG profiles, links to
 * http, https and mailto, pictures written into the page as PNG, JPEG, GIF or WebP, and styles
 * that load nothing (`postcss`). `removed` says what was cut, or is empty.
 *
 * Null when a second pass changes the output: markup the parser reads differently each time
 * (mutation XSS) is refused rather than published.
 */
export const cleanArtifactHtml = (html: string) => {
  const cleaned = cleanOnce(html);

  return cleanOnce(cleaned.html).html === cleaned.html ? cleaned : null;
};

/** The policy the page carries itself too, in case it is saved and opened as a file. */
const PAGE_POLICY = `${REPORT_POLICY}; script-src 'none'; form-action 'none'; base-uri 'none'`;

/**
 * The published page: the cleaned report in the panel's own report stylesheet, light or dark as
 * the reader's system is, in the language its member read it in. Record handles the browser
 * did not resolve are dropped. Null when the HTML can't be cleaned (`cleanArtifactHtml`).
 */
export const publishedPage = (
  title: string,
  content: string,
  language: (typeof LANGUAGES)[number] = 'en',
) => {
  const cleaned = cleanArtifactHtml(content.replaceAll(REFERENCE_PATTERN, ''));

  if (!cleaned) return null;

  return [
    '<!doctype html>',
    `<html lang="${language}">`,
    '<head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${PAGE_POLICY}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="referrer" content="no-referrer">',
    '<meta name="robots" content="noindex, nofollow, noarchive">',
    '<base target="_blank">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>:root { color-scheme: light dark; }${REPORT_STYLE}</style>`,
    '</head>',
    `<body>${cleaned.html}</body>`,
    '</html>',
  ].join('\n');
};
