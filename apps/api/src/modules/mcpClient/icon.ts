import { load } from 'cheerio';
import { linkUrl } from '~/lib/outbound';
import { logger } from '~/logger';
import { fetchChecked, inlineData, inlineImage, readCapped } from './iconFetch';
import { apexOf, sameSite } from './iconSite';
import { oneMcpUrl } from './oneConnect';
import type { ServerInfo } from './remote';

const log = logger.child({ component: 'mcp-icon' });

const HTML_BYTES = 256 * 1024;

const DEADLINE_MS = 9000;

const MAX_CANDIDATES = 5;

const RASTER_TYPE = /png|webp|icon|jpe?g|gif/;

const RASTER_HREF = /\.(png|webp|ico|jpe?g|gif)(\?|#|$)/i;

interface Link {
  rel: string[];
  type: string;
  href: string;
  size: number;
}

const RANKS = [
  (link: Link) => link.rel.some((rel) => rel.startsWith('apple-touch-icon')),
  (link: Link) =>
    link.rel.includes('icon') && (RASTER_TYPE.test(link.type) || RASTER_HREF.test(link.href)),
  (link: Link) => link.rel.includes('icon'),
];

const isSvg = (link: Link) =>
  link.type.includes('svg') ||
  /\.svg(\?|#|$)/i.test(link.href) ||
  link.href.startsWith('data:image/svg');

const sizeOf = (sizes: string) =>
  Math.max(0, ...[...sizes.matchAll(/(\d+)x\d+/gi)].map((match) => Number(match[1])));

const unique = (values: (string | null | undefined)[]) => [
  ...new Set(values.filter((value) => typeof value === 'string')),
];

const candidateOf = (href: string, base: string) =>
  href.startsWith('data:') ? href : (linkUrl(href, base)?.href ?? null);

const linkIcon = (html: string, base: string) => {
  const $ = load(html);

  const links = $('link[rel][href]')
    .toArray()
    .map((link) => ({
      rel: ($(link).attr('rel') ?? '').toLowerCase().split(/\s+/),
      type: ($(link).attr('type') ?? '').toLowerCase(),
      href: ($(link).attr('href') ?? '').trim(),
      size: sizeOf($(link).attr('sizes') ?? ''),
    }))
    .filter((link) => !isSvg(link));

  const ranked = RANKS.flatMap((rank) => links.filter(rank).toSorted((a, b) => b.size - a.size));

  return unique(ranked.map((link) => candidateOf(link.href, base))).slice(0, MAX_CANDIDATES);
};

const failed = (url: string, signal: AbortSignal) => (err: unknown) => {
  if (!signal.aborted) log.warn({ url, err }, 'MCP icon lookup failed');

  return null;
};

const iconFrom = (candidate: string, signal: AbortSignal) =>
  candidate.startsWith('data:')
    ? Promise.resolve(inlineData(candidate))
    : inlineImage(candidate, signal).catch(failed(candidate, signal));

const firstInOrder = async (candidates: string[], signal: AbortSignal): Promise<string | null> => {
  const [head, ...rest] = candidates;

  if (head === undefined || signal.aborted) return null;

  return (await iconFrom(head, signal)) ?? firstInOrder(rest, signal);
};

const htmlIcon = async (target: string, signal: AbortSignal) => {
  const checked = await fetchChecked(target, 'text/html', HTML_BYTES * 4, signal);

  if (!checked) return null;

  const { response, finalUrl } = checked;

  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('text/html')) {
    await response.body?.cancel().catch(() => undefined);

    return null;
  }

  const decoder = new TextDecoder();
  let html = '';

  await readCapped(response, HTML_BYTES, signal, (chunk) => {
    html += decoder.decode(chunk, { stream: true });

    return html.includes('</head>');
  });

  return signal.aborted ? null : firstInOrder(linkIcon(html, finalUrl), signal);
};

const faviconAt = (origin: string, signal: AbortSignal) =>
  inlineImage(new URL('/favicon.ico', origin).href, signal);

const firstOf = async (lookups: Promise<string | null>[], index = 0): Promise<string | null> => {
  const lookup = lookups[index];

  if (!lookup) return null;

  return (await lookup) ?? firstOf(lookups, index + 1);
};

const firstFound = async (
  targets: string[],
  find: (target: string, signal: AbortSignal) => Promise<string | null>,
  deadline: AbortSignal,
) => {
  const stage = new AbortController();
  const stop = () => stage.abort();

  deadline.addEventListener('abort', stop, { once: true });

  try {
    return await firstOf(
      targets.map((target) => find(target, stage.signal).catch(failed(target, stage.signal))),
    );
  } finally {
    deadline.removeEventListener('abort', stop);
    stage.abort();
  }
};

const declaredIcon = (info: ServerInfo | null, sites: URL[], signal: AbortSignal) => {
  const allowed = (src: string) => {
    const url = linkUrl(src);

    return url !== null && sites.some((site) => sameSite(url, site));
  };

  const candidates = (info?.icons ?? [])
    .map((icon) => icon.src.trim())
    .filter((src) => src.startsWith('data:') || allowed(src))
    .slice(0, MAX_CANDIDATES);

  return firstInOrder(candidates, signal);
};

const discover = async (url: string, info: ServerInfo | null, signal: AbortSignal) => {
  const mcp = linkUrl(url);

  if (!mcp) return null;

  const website = info?.websiteUrl ? linkUrl(info.websiteUrl) : null;
  const declared = await declaredIcon(info, website ? [mcp, website] : [mcp], signal);

  if (declared) return declared;

  const own = unique([`${mcp.origin}/`, apexOf(mcp) && `${apexOf(mcp)}/`]);
  const pages = unique([website?.href, website && `${website.origin}/`, ...own]);
  const found = await firstFound(pages, htmlIcon, signal);

  return found ?? (signal.aborted ? null : firstFound(own, faviconAt, signal));
};

const expiry = (signal: AbortSignal) =>
  new Promise<null>((resolve) => signal.addEventListener('abort', () => resolve(null)));

export const discoverMcpIcon = async (
  url: string,
  info?: ServerInfo | null,
): Promise<string | null> => {
  // Its apps show their own logos.
  if (url === oneMcpUrl()) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEADLINE_MS);

  timer.unref();

  try {
    const icon = await Promise.race([
      discover(url, info ?? null, controller.signal),
      expiry(controller.signal),
    ]);

    if (!icon && controller.signal.aborted) log.warn({ url }, 'MCP icon lookup ran out of time');

    return icon;
  } catch (err) {
    log.warn({ url, err }, 'MCP icon lookup failed');

    return null;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
};
