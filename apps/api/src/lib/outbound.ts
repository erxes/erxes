import { lookup as dnsLookup } from 'node:dns';
import { lookup as dnsLookupAll } from 'node:dns/promises';
import { type IncomingHttpHeaders, type IncomingMessage, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { Readable, Transform } from 'node:stream';
import { openScope } from '@erxes/core-db';
import ipaddr from 'ipaddr.js';
import { config } from '~/config';

/**
 * Requests to addresses members type in (webhooks, automation calls). Outside
 * development they must be https and may only reach public unicast addresses,
 * checked on the address actually connected to, so DNS can't be used to slip
 * past (SSRF).
 */

/**
 * Anything but a public unicast address: private, loopback, link-local,
 * metadata, multicast, reserved, and IPv6 forms that carry an IPv4 address
 * (NAT64, 6to4, Teredo). IPv4-mapped IPv6 is judged as its IPv4 address.
 */
export const isPrivateAddress = (address: string) =>
  !ipaddr.isValid(address) || ipaddr.process(address).range() !== 'unicast';

export class OutboundError extends Error {}

/** Checks a URL members give before saving it. */
export const assertOutboundUrl = (raw: string) => {
  const url = new URL(raw);

  if (url.protocol !== 'https:' && !(config.outbound.allowPrivate && url.protocol === 'http:')) {
    throw new OutboundError('Use an https address');
  }

  if (url.username || url.password) throw new OutboundError("Don't put credentials in the address");

  // An IPv6 literal keeps its brackets in `hostname`, and Node connects to a literal without a lookup.
  const host = url.hostname.replace(/^\[(.*)\]$/, '$1');

  if (!config.outbound.allowPrivate && isIP(host) && isPrivateAddress(host)) {
    throw new OutboundError('Private and local addresses are not allowed');
  }

  return url;
};

/**
 * The address to connect to for a host members type in, for services that
 * aren't HTTP (an SMTP server): refused when it is, or resolves to, a private
 * one. Connect to what it returns, so DNS can't change it in between.
 */
export const publicAddressOf = async (host: string) => {
  const addresses = isIP(host) ? [{ address: host }] : await dnsLookupAll(host, { all: true });
  const [first] = addresses;

  if (!config.outbound.allowPrivate && addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new OutboundError(`${host} is a private address`);
  }

  if (!first) throw new OutboundError(`${host} has no address`);

  return first.address;
};

/** Resolves like `dns.lookup`, refusing hosts with a private address (checked where it connects). */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '');

    const [first] = addresses;

    const bad =
      !config.outbound.allowPrivate && addresses.some((entry) => isPrivateAddress(entry.address));

    if (bad || !first) {
      return callback(new OutboundError(`${hostname} resolves to a private address`), '');
    }

    return options.all ? callback(null, addresses) : callback(null, first.address, first.family);
  });
};

export interface OutboundResponse {
  status: number;
  /** The first 2 KB of the body, or all of it up to the `maxBytes` asked for. */
  body: string;
  ms: number;
}

const BODILESS = new Set(['GET', 'HEAD']);

export interface OutboundRequest {
  method: string;
  /** Empty for none. */
  body: Buffer | string;
  headers: Record<string, string>;
  timeoutMs?: number;
  /** The body read at most; the rest is dropped. */
  maxBytes?: number;
  /** `fail` rejects an answer longer than `maxBytes` instead of cutting it. */
  overflow?: 'cut' | 'fail';
  /**
   * Called once the whole request is handed to the network: from then on a failure may come
   * after the remote got it. A refused connection or an unknown host fails before this.
   */
  onSent?: () => void;
  /**
   * Opens a connection of its own instead of reusing a kept-alive one, which the remote may have
   * closed meanwhile: a reset after `onSent` then means the remote dropped this request.
   */
  freshConnection?: boolean;
}

export interface OutboundAnswer {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
  ms: number;
}

/**
 * Sends one request; resolves with any HTTP answer, its body cut at `maxBytes`, rejects on
 * network errors and timeouts. Never inside a tenant scope: a slow remote would hold its
 * transaction and row locks open. Read in a short scope, call out after it.
 */
export const requestOutbound = async (raw: string, request: OutboundRequest) => {
  if (openScope()) {
    throw new Error(
      'An outbound call was made inside a database transaction; call out after it ends',
    );
  }

  const { method, body, headers, timeoutMs = 10_000, maxBytes = 2048, overflow = 'cut' } = request;
  const url = assertOutboundUrl(raw);
  const started = Date.now();
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest;

  return new Promise<OutboundAnswer>((resolve, reject) => {
    const req = send(
      url,
      {
        method,
        // A GET or HEAD without a body sends no length; anything else says its length, 0 too.
        headers:
          body.length || !BODILESS.has(method)
            ? { ...headers, 'Content-Length': String(Buffer.byteLength(body)) }
            : headers,
        lookup: safeLookup,
        timeout: timeoutMs,
        ...(request.freshConnection && { agent: false }),
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;

        res.on('data', (chunk: Buffer) => {
          if (size < maxBytes) chunks.push(chunk);
          size += chunk.length;

          if (size > maxBytes && overflow === 'fail') {
            res.destroy(new OutboundError(`the answer is over ${maxBytes} bytes`));
          }
        });
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).subarray(0, maxBytes),
            ms: Date.now() - started,
          }),
        );
        res.on('error', reject);
      },
    );

    req.on('timeout', () =>
      req.destroy(new OutboundError(`no answer within ${timeoutMs / 1000} s`)),
    );

    if (request.onSent) req.on('finish', request.onSent);
    req.on('error', reject);
    req.end(body);
  });
};

/**
 * POSTs `body` and reads the first 2 KB of the answer, as `requestOutbound`; with `maxBytes`,
 * the whole answer up to that size, and an answer over it rejects.
 */
export const postOutbound = async (
  raw: string,
  body: string,
  headers: Record<string, string>,
  { timeoutMs = 10_000, maxBytes }: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<OutboundResponse> => {
  const answer = await requestOutbound(raw, {
    method: 'POST',
    body,
    headers,
    timeoutMs,
    ...(maxBytes ? { maxBytes, overflow: 'fail' as const } : {}),
  });

  return {
    status: answer.status,
    body: answer.body.toString('utf8').slice(0, maxBytes ? undefined : 2048),
    ms: answer.ms,
  };
};

const NO_BODY_STATUSES = new Set([101, 204, 205, 304]);

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

const MAX_REDIRECTS = 5;

const capped = (maxBytes: number) => {
  let size = 0;

  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;

      if (size > maxBytes) return done(new OutboundError(`the answer is over ${maxBytes} bytes`));

      return done(null, chunk);
    },
  });
};

const headersOf = (raw: IncomingHttpHeaders) => {
  const headers = new Headers();

  for (const [name, value] of Object.entries(raw)) {
    if (Array.isArray(value)) value.forEach((item) => headers.append(name, item));
    else if (value !== undefined) headers.set(name, value);
  }

  return headers;
};

export interface FetchOutboundOptions {
  timeoutMs?: number;
  maxBytes?: number;
}

const sendOnce = async (url: URL, request: Request, options: Required<FetchOutboundOptions>) => {
  const body = request.body ? Buffer.from(await request.arrayBuffer()) : null;
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
  const headers = Object.fromEntries(request.headers);

  return new Promise<Response>((resolve, reject) => {
    let answer: IncomingMessage | null = null;
    let piped: Transform | null = null;

    const abort = () => {
      const error = new OutboundError('the request was cancelled');

      piped?.destroy(error);
      answer?.destroy(error);
      req.destroy(error);
    };

    const detach = () => request.signal.removeEventListener('abort', abort);

    const req = send(
      url,
      {
        method: request.method,
        headers: body ? { ...headers, 'content-length': String(body.length) } : headers,
        lookup: safeLookup,
        timeout: options.timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const empty = NO_BODY_STATUSES.has(status) || request.method === 'HEAD';
        piped = empty ? null : res.pipe(capped(options.maxBytes));
        answer = res;
        res.once('error', (error) => piped?.destroy(error));
        res.once('end', detach);
        res.once('close', detach);
        resolve(
          new Response(piped ? Readable.toWeb(piped) : null, {
            status,
            headers: headersOf(res.headers),
          }),
        );
      },
    );

    req.once('close', () => {
      if (!answer) detach();
    });

    if (request.signal.aborted) abort();
    else request.signal.addEventListener('abort', abort, { once: true });
    req.on('timeout', () =>
      req.destroy(new OutboundError(`no answer within ${options.timeoutMs / 1000} s`)),
    );
    req.on('error', reject);
    req.end(body ?? undefined);
  });
};

const followed = async (
  raw: string,
  request: Request,
  options: Required<FetchOutboundOptions>,
  left: number,
): Promise<Response> => {
  const url = assertOutboundUrl(raw);
  const response = await sendOnce(url, request, options);
  const location = response.headers.get('location');

  if (!REDIRECTS.has(response.status) || !location || request.redirect === 'manual') {
    return response;
  }

  if (left <= 0) throw new OutboundError('too many redirects');

  await response.body?.cancel();

  if (request.redirect === 'error') throw new OutboundError('redirects are not allowed');

  const next = new URL(location, url).toString();
  const asGet = response.status === 303 || request.method === 'POST';

  return followed(
    next,
    asGet ? new Request(next, { method: 'GET', headers: request.headers }) : request,
    options,
    left - 1,
  );
};

export const fetchOutbound =
  ({ timeoutMs = 30_000, maxBytes = 5_000_000 }: FetchOutboundOptions = {}) =>
  async (input: string | URL, init?: RequestInit): Promise<Response> => {
    if (openScope()) {
      throw new Error(
        'An outbound call was made inside a database transaction; call out after it ends',
      );
    }

    const raw = String(input);

    return followed(raw, new Request(raw, init), { timeoutMs, maxBytes }, MAX_REDIRECTS);
  };

export const linkUrl = (raw: string, base?: string) => {
  const url = URL.parse(raw.trim(), base);

  if (!url || url.href.length > 2000 || url.username || url.password) return null;

  const http = url.protocol === 'http:' && config.outbound.allowPrivate;

  return url.protocol === 'https:' || http ? url : null;
};

export const publicLinkUrl = async (raw: string, base?: string): Promise<URL | null> => {
  const url = linkUrl(raw, base);

  if (!url || config.outbound.allowPrivate) return url;

  try {
    assertOutboundUrl(url.href);
    await publicAddressOf(url.hostname.replace(/^\[(.*)\]$/, '$1'));

    return url;
  } catch {
    return null;
  }
};
