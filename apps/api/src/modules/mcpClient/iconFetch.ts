import { fetchOutbound, linkUrl } from '~/lib/outbound';
import { repeatWhile } from '~/lib/sequence';
import { isErxesHost } from './remote';

const ICON_BYTES = 64 * 1024;

const TIMEOUT_MS = 4000;

const MAX_HOPS = 5;

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

const RASTER_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/x-icon',
]);

const TYPE_ALIASES: Record<string, string> = { 'image/vnd.microsoft.icon': 'image/x-icon' };

const RASTER_DATA = /^data:(image\/(?:png|jpeg|webp|gif|x-icon));base64,([A-Za-z0-9+/]+={0,2})$/;

const IMAGE_ACCEPT = 'image/png,image/webp,image/x-icon,image/jpeg,image/gif;q=0.9';

const startsWith = (bytes: Uint8Array, prefix: number[], offset = 0) =>
  prefix.every((byte, index) => bytes[offset + index] === byte);

const ascii = (text: string) => Array.from(Buffer.from(text, 'latin1'));

const MAGIC: [string, (bytes: Uint8Array) => boolean][] = [
  ['image/png', (bytes) => startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ['image/jpeg', (bytes) => startsWith(bytes, [0xff, 0xd8, 0xff])],
  [
    'image/gif',
    (bytes) => startsWith(bytes, ascii('GIF87a')) || startsWith(bytes, ascii('GIF89a')),
  ],
  [
    'image/webp',
    (bytes) => startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8),
  ],
  ['image/x-icon', (bytes) => startsWith(bytes, [0, 0, 1, 0]) || startsWith(bytes, [0, 0, 2, 0])],
];

const rasterKind = (bytes: Uint8Array) => MAGIC.find(([, matches]) => matches(bytes))?.[0] ?? null;

const dataUri = (bytes: Uint8Array) => {
  const kind = rasterKind(bytes);

  return kind ? `data:${kind};base64,${Buffer.from(bytes).toString('base64')}` : null;
};

export const inlineData = (src: string) => {
  const match = RASTER_DATA.exec(src.trim());
  const payload = match?.[2];

  if (!payload || (payload.length * 3) / 4 > ICON_BYTES + 2) return null;

  const bytes = Buffer.from(payload, 'base64');

  return bytes.byteLength <= ICON_BYTES ? dataUri(bytes) : null;
};

const fetchable = (url: string) => !isErxesHost(url);

export interface Checked {
  response: Response;
  finalUrl: string;
}

export const fetchChecked = async (
  url: string,
  accept: string,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Checked | null> => {
  const send = fetchOutbound({ timeoutMs: TIMEOUT_MS, maxBytes });

  const hop = async (current: string, left: number): Promise<Checked | null> => {
    if (signal.aborted || !fetchable(current)) return null;

    const response = await send(current, { headers: { accept }, redirect: 'manual', signal });
    const location = response.headers.get('location');

    if (!REDIRECTS.has(response.status) || !location) return { response, finalUrl: current };

    await response.body?.cancel().catch(() => undefined);

    const next = linkUrl(location, current)?.href;

    return next && left > 0 ? hop(next, left - 1) : null;
  };

  return hop(url, MAX_HOPS);
};

export interface Read {
  bytes: Uint8Array;
  complete: boolean;
}

export const readCapped = async (
  response: Response,
  limit: number,
  signal: AbortSignal,
  enough: (chunk: Uint8Array) => boolean = () => false,
): Promise<Read> => {
  const reader = response.body?.getReader();

  if (!reader) return { bytes: new Uint8Array(), complete: true };

  const chunks: Uint8Array[] = [];
  const cancel = () => void reader.cancel().catch(() => undefined);
  let size = 0;
  let ended = false;

  signal.addEventListener('abort', cancel, { once: true });

  try {
    await repeatWhile(Math.ceil(limit / 64) + 1, async () => {
      if (signal.aborted) return false;

      const read = await reader.read().catch(() => null);
      const chunk: unknown = read?.value;

      ended = read?.done === true;

      if (!(chunk instanceof Uint8Array)) return false;

      chunks.push(chunk);
      size += chunk.byteLength;

      return size <= limit && !enough(chunk);
    });
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }

  return { bytes: Buffer.concat(chunks), complete: ended && size <= limit && !signal.aborted };
};

const rasterType = (response: Response) => {
  const raw = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
  const type = raw ? (TYPE_ALIASES[raw] ?? raw) : '';

  return RASTER_TYPES.has(type);
};

const tooLong = (response: Response) =>
  Number(response.headers.get('content-length') ?? 0) > ICON_BYTES;

export const inlineImage = async (url: string, signal: AbortSignal) => {
  const checked = await fetchChecked(url, IMAGE_ACCEPT, ICON_BYTES + 1, signal);

  if (!checked) return null;

  const { response } = checked;

  if (!response.ok || !rasterType(response) || tooLong(response)) {
    await response.body?.cancel().catch(() => undefined);

    return null;
  }

  const read = await readCapped(response, ICON_BYTES, signal);

  return read.complete ? dataUri(read.bytes) : null;
};
