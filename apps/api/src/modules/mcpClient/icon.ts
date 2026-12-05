import { setTimeout as sleep } from 'node:timers/promises';
import { load } from 'cheerio';
import { fetchOutbound, linkUrl } from '~/lib/outbound';
import { repeatWhile } from '~/lib/sequence';
import { isErxesHost, type ServerInfo } from './remote';

const DATA_BYTES = 32 * 1024;

const HTML_BYTES = 256 * 1024;

const TIMEOUT_MS = 4000;

const DEADLINE_MS = 9000;

const RASTER_DATA = /^data:image\/(png|jpeg|webp|gif|x-icon);base64,[A-Za-z0-9+/]+={0,2}$/;

const TWO_PART_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'com.au',
  'net.au',
  'org.au',
  'co.nz',
  'co.jp',
  'co.kr',
  'co.in',
  'co.za',
  'com.br',
  'com.cn',
  'com.mx',
  'com.sg',
  'com.tr',
  'com.mn',
  'org.mn',
  'gov.mn',
  'edu.mn',
]);

const iconHref = (raw: string, base?: string) => {
  const value = raw.trim();

  if (value.startsWith('data:')) {
    return RASTER_DATA.test(value) && value.length <= DATA_BYTES ? value : null;
  }

  return linkUrl(value, base)?.href ?? null;
};

const fetchable = (url: string) => !isErxesHost(url);

const apexOf = (url: URL) => {
  const labels = url.hostname.split('.');

  if (labels.length < 3 || /^[\d.]+$/.test(url.hostname)) return null;

  const suffix = labels.slice(-2).join('.');
  const keep = TWO_PART_SUFFIXES.has(suffix) ? 3 : 2;

  if (labels.length <= keep) return null;

  return `${url.protocol}//${labels.slice(-keep).join('.')}${url.port ? `:${url.port}` : ''}`;
};

const readCapped = async (response: Response) => {
  const reader = response.body?.getReader();

  if (!reader) return '';

  const decoder = new TextDecoder();
  let text = '';
  let size = 0;

  await repeatWhile(HTML_BYTES / 1024, async () => {
    const chunk: unknown = (await reader.read()).value;

    if (!(chunk instanceof Uint8Array)) return false;

    size += chunk.byteLength;
    text += decoder.decode(chunk, { stream: true });

    return size < HTML_BYTES && !text.includes('</head>');
  });

  await reader.cancel().catch(() => undefined);

  return text;
};

const RANKS = [
  (rel: string[], type: string, href: string) =>
    rel.includes('icon') && (/svg|png/.test(type) || /\.(svg|png)(\?|$)/i.test(href)),
  (rel: string[]) => rel.includes('apple-touch-icon'),
  (rel: string[]) => rel.includes('shortcut') && rel.includes('icon'),
  (rel: string[]) => rel.includes('icon'),
];

const linkIcon = (html: string, base: string) => {
  const $ = load(html);

  const links = $('link[rel][href]')
    .toArray()
    .map((link) => ({
      rel: ($(link).attr('rel') ?? '').toLowerCase().split(/\s+/),
      type: ($(link).attr('type') ?? '').toLowerCase(),
      href: $(link).attr('href') ?? '',
    }));

  const ranked = RANKS.flatMap((rank) =>
    links.filter((link) => rank(link.rel, link.type, link.href)),
  );

  return ranked.map((link) => iconHref(link.href, base)).find((href) => href !== null) ?? null;
};

const send = fetchOutbound({ timeoutMs: TIMEOUT_MS });

const htmlIcon = async (origin: string) => {
  if (!fetchable(origin)) return null;

  const response = await send(origin, { headers: { accept: 'text/html' } });
  const type = response.headers.get('content-type') ?? '';

  if (!response.ok || !type.includes('text/html')) {
    await response.body?.cancel();

    return null;
  }

  return linkIcon(await readCapped(response), origin);
};

const isImage = (response: Response) => {
  const type = response.headers.get('content-type') ?? '';

  return response.ok && (type.startsWith('image/') || type.includes('x-icon'));
};

const faviconAt = async (origin: string) => {
  const url = `${origin}/favicon.ico`;

  if (!fetchable(url)) return null;

  const head = await send(url, { method: 'HEAD' });
  const response = head.status === 405 ? await send(url, { method: 'GET' }) : head;

  await response.body?.cancel();

  return isImage(response) ? url : null;
};

const firstFound = async (origins: string[], find: (origin: string) => Promise<string | null>) => {
  const found = await Promise.all(origins.map((origin) => find(origin).catch(() => null)));

  return found.find((icon) => icon !== null) ?? null;
};

const unique = (origins: (string | null)[]) => [
  ...new Set(origins.filter((origin) => origin !== null)),
];

const declaredIcon = (info: ServerInfo | null | undefined) =>
  (info?.icons ?? []).map((icon) => iconHref(icon.src)).find((href) => href !== null) ?? null;

const discover = async (url: string, info: ServerInfo | null | undefined) => {
  const declared = declaredIcon(info);

  if (declared) return declared;

  const mcp = linkUrl(url);

  if (!mcp) return null;

  const website = (info?.websiteUrl && linkUrl(info.websiteUrl)?.origin) || null;
  const own = unique([mcp.origin, apexOf(mcp)]);

  return (
    (await firstFound(unique([website, ...own]), htmlIcon)) ?? (await firstFound(own, faviconAt))
  );
};

export const discoverMcpIcon = async (
  url: string,
  info?: ServerInfo | null,
): Promise<string | null> => {
  try {
    return await Promise.race([discover(url, info), sleep(DEADLINE_MS, null, { ref: false })]);
  } catch {
    return null;
  }
};
