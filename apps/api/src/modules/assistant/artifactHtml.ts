import { REFERENCE_PATTERN, REPORT_POLICY, REPORT_STYLE } from '@erxes/core-contract';
import type { LANGUAGES } from '@erxes/core-db/enums';
import { load, type CheerioAPI } from 'cheerio';
import { type Element, isTag, isText } from 'domhandler';
import { escapeHtml } from '~/modules/email/templates';
import { cleanStyleAttribute, cleanStylesheet, isInertCss, RASTER_DATA_URI } from './artifactCss';
import {
  DROPPED,
  FORM_ATTRIBUTES,
  HTML_ATTRIBUTES,
  HTML_TAGS,
  REASONS,
  type Reason,
  RESOURCE_ATTRIBUTES,
  SILENTLY_DROPPED,
  SVG_ATTRIBUTES,
  SVG_TAGS,
} from './artifactHtmlRules';

const SVG = 'http://www.w3.org/2000/svg';
const HTML = 'http://www.w3.org/1999/xhtml';

/** Schemes a published link may open. */
const LINK_SCHEMES = new Set(['http:', 'https:', 'mailto:']);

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

interface Cleaning {
  $: CheerioAPI;
  removed: Set<Reason>;
}

const isSvg = (element: Element) => element.namespace === SVG;

const allowedAttribute = (element: Element, name: string) =>
  name.startsWith('aria-') ||
  name.startsWith('data-') ||
  (isSvg(element) ? SVG_ATTRIBUTES : HTML_ATTRIBUTES).has(name);

/** Keeps an `<a>`'s href when it is a safe link: outside links open in a new tab, without the referrer. */
const cleanLink = (
  { $, removed }: Cleaning,
  element: Element,
  attribute: string,
  value: string,
) => {
  const link = linkOf(value);
  const anchor = $(element);

  anchor.removeAttr(attribute);

  if (!link) {
    removed.add(REASONS.link);

    return;
  }

  anchor.attr('href', link.href);

  if (link.inPage) {
    anchor.attr('target', '_self');
  } else {
    anchor.attr('target', '_blank').attr('rel', 'noopener noreferrer');
  }
};

/**
 * An attribute that addresses something (`href`, `xlink:href`, `src`): kept only where it loads
 * nothing — a link on `<a>`, a raster picture on `<img>`, a shape in the page on SVG `<use>`.
 */
const cleanAddress = (cleaning: Cleaning, element: Element, attribute: string, value: string) => {
  const tag = element.name.toLowerCase();
  const source = attribute.toLowerCase() === 'src';

  if (source && tag === 'img' && !isSvg(element) && RASTER_DATA_URI.test(addressOf(value))) {
    return;
  }

  if (!source && tag === 'a') return cleanLink(cleaning, element, attribute, value);

  if (!source && tag === 'use' && isSvg(element) && /^#[\w-]+$/.test(addressOf(value))) return;

  cleaning.$(element).removeAttr(attribute);
  cleaning.removed.add(REASONS.resource);
};

/** Names and text: never read as CSS. */
const TEXT_ATTRIBUTES = new Set(['class', 'id', 'title', 'lang', 'dir', 'role']);

/** Why an attribute goes, `quietly` for one the page has no use for, or null when it stays. */
const attributeProblem = (element: Element, name: string, value: string) => {
  if (name.startsWith('on')) return REASONS.handler;

  if (RESOURCE_ATTRIBUTES.has(name)) return REASONS.resource;

  if (FORM_ATTRIBUTES.has(name)) return REASONS.form;

  if (!allowedAttribute(element, name)) return 'quietly';

  // SVG paints and references are CSS values: `fill="url(https://…)"` would load.
  const painted =
    isSvg(element) &&
    !TEXT_ATTRIBUTES.has(name) &&
    !name.startsWith('aria-') &&
    !name.startsWith('data-');

  return !painted || isInertCss(value) ? null : REASONS.style;
};

const cleanAttributes = (cleaning: Cleaning, element: Element) => {
  const { $, removed } = cleaning;

  // Core sets where links open; the report doesn't.
  $(element).removeAttr('target').removeAttr('rel');

  for (const [attribute, value] of Object.entries(element.attribs)) {
    const name = attribute.toLowerCase();

    if (name === 'style') {
      const style = cleanStyleAttribute(value);

      if (style.removed) removed.add(REASONS.style);

      if (style.css) $(element).attr('style', style.css);
      else $(element).removeAttr(attribute);
    } else if (name === 'href' || name.endsWith(':href') || name === 'src') {
      cleanAddress(cleaning, element, attribute, value);
    } else {
      const problem = attributeProblem(element, name, value);

      if (problem) $(element).removeAttr(attribute);

      if (problem && problem !== 'quietly') removed.add(problem);
    }
  }
};

/** A `<style>` keeps only its cleaned rules and no attributes. */
const cleanStyleElement = ({ $, removed }: Cleaning, element: Element) => {
  const sheet = cleanStylesheet($(element).text());

  if (sheet.removed) removed.add(REASONS.style);

  for (const attribute of Object.keys(element.attribs)) $(element).removeAttr(attribute);

  $(element).text(sheet.css);
};

const cleanElement = (cleaning: Cleaning, element: Element) => {
  const tag = element.name.toLowerCase();
  const node = cleaning.$(element);
  const dropped = DROPPED.get(tag);

  if (dropped) {
    cleaning.removed.add(dropped);
    node.remove();

    return;
  }

  const known =
    (element.namespace === HTML && HTML_TAGS.has(tag)) || (isSvg(element) && SVG_TAGS.has(tag));

  if (!known) {
    if (SILENTLY_DROPPED.has(tag) || (element.namespace !== HTML && !isSvg(element))) node.remove();
    else node.replaceWith(node.contents());

    return;
  }

  if (tag === 'style') {
    cleanStyleElement(cleaning, element);

    return;
  }

  cleanAttributes(cleaning, element);
};

/** One pass: parse as a fragment of `<body>`, keep elements, text and allowed attributes, write it out. */
const cleanOnce = (html: string) => {
  const $ = load(html, null, false);
  const cleaning: Cleaning = { $, removed: new Set() };
  const all = $.root().find('*').addBack();

  // Comments, doctypes and processing instructions say nothing a reader sees.
  all
    .contents()
    .filter((_index, node) => !isTag(node) && !isText(node))
    .remove();

  for (const element of $.root().find('*').toArray()) cleanElement(cleaning, element);

  return { html: $.html(), removed: [...cleaning.removed] };
};

/**
 * A report's HTML with only static content left: an allowlist of HTML and SVG elements and
 * attributes, links to http, https and mailto, pictures written into the page as PNG, JPEG,
 * GIF or WebP, and styles that load nothing. Parsed and written by an HTML5 parser, so what
 * the browser reads is what was checked. `removed` says what was cut, or is empty.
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
