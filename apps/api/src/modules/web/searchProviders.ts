import { setTimeout as sleep } from 'node:timers/promises';
import { load } from 'cheerio';
import { z } from 'zod';
import { config } from '~/config';
import { OutboundError, type OutboundRequest, requestOutbound } from '~/lib/outbound';
import { logger } from '~/logger';
import { BROWSER, getPage } from './getPage';

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

const RETRY_MS = 1500;

const SEARXNG_RETRY_MS = 250;

const TRANSIENT_STATUSES = new Set([502, 503, 504]);

export const SEARCH_TIMEOUT_MS = 15_000;

const API_MAX_BYTES = 1_000_000;

const nullableText = z
  .string()
  .nullish()
  .transform((value) => value ?? '');

const SearxngResponse = z.object({
  results: z.array(
    z.object({
      title: nullableText,
      url: z.string().nullish(),
      content: nullableText,
    }),
  ),
  unresponsive_engines: z.array(z.unknown()).optional(),
});

const TavilyResponse = z.object({
  results: z.array(
    z.object({
      title: z.string().default(''),
      url: z.string(),
      content: z.string().default(''),
    }),
  ),
});

const BraveResponse = z.object({
  web: z
    .object({
      results: z.array(
        z.object({
          title: z.string().default(''),
          url: z.string(),
          description: z.string().default(''),
        }),
      ),
    })
    .optional(),
});

export const cleanSearchText = (text: string) => text.replace(/\s+/g, ' ').trim();

const parseJson = (body: string): unknown => {
  try {
    return JSON.parse(body);
  } catch {
    throw new OutboundError('Unexpected web search response');
  }
};

const normalizeResults = (
  items: readonly { title: string; url: string | null | undefined; snippet: string }[],
  limit: number,
): SearchResult[] => {
  const seen = new Set<string>();
  const out: SearchResult[] = [];

  for (const item of items) {
    const url = item.url?.trim();

    if (!url || !/^https?:\/\//.test(url) || seen.has(url)) continue;

    seen.add(url);
    out.push({ title: cleanSearchText(item.title), url, snippet: cleanSearchText(item.snippet) });

    if (out.length >= limit) break;
  }

  return out;
};

const searxngEndpoint = (baseUrl: string, query: string) => {
  const url = URL.parse(baseUrl);

  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    throw new OutboundError('SEARXNG_URL must be an http or https address');
  }

  const path = url.pathname.replace(/\/+$/, '');

  url.pathname = path.endsWith('/search') ? path : `${path}/search`;
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');

  return url;
};

const readCappedText = async (response: Response, maxBytes: number) => {
  const declared = Number(response.headers.get('content-length'));

  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new OutboundError(`Web search response exceeded ${maxBytes} bytes`);
  }

  if (!response.body) return '';

  const decoder = new TextDecoder();
  let size = 0;
  let text = '';

  try {
    await response.body.pipeTo(
      new WritableStream({
        write(chunk: unknown) {
          if (!(chunk instanceof Uint8Array)) return;

          size += chunk.byteLength;

          if (size > maxBytes) {
            throw new OutboundError(`Web search response exceeded ${maxBytes} bytes`);
          }

          text += decoder.decode(chunk, { stream: true });
        },
      }),
    );

    return text + decoder.decode();
  } catch (error) {
    if (error instanceof OutboundError) throw error;

    throw new OutboundError('Web search connection was interrupted');
  }
};

const fetchSearxng = async (url: URL, timeoutMs: number) =>
  fetch(url, {
    method: 'GET',
    headers: { accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  });

const searxngFetchError = (error: unknown) =>
  error instanceof Error && error.name === 'TimeoutError'
    ? new OutboundError(`Web search timed out after ${SEARCH_TIMEOUT_MS / 1000} s`)
    : new OutboundError('Web search service could not be reached');

const fetchSearxngWithRetry = async (url: URL) => {
  const deadline = Date.now() + SEARCH_TIMEOUT_MS;

  try {
    const first = await fetchSearxng(url, SEARCH_TIMEOUT_MS);

    if (!TRANSIENT_STATUSES.has(first.status) || deadline - Date.now() <= SEARXNG_RETRY_MS) {
      return first;
    }

    await first.body?.cancel().catch(() => undefined);
  } catch (error) {
    // Only retry fast transport failures (e.g. rolling pod restart); a timeout already spent the budget.
    if (
      (error instanceof Error && error.name === 'TimeoutError') ||
      deadline - Date.now() <= SEARXNG_RETRY_MS
    ) {
      throw searxngFetchError(error);
    }
  }

  await sleep(SEARXNG_RETRY_MS);

  const remaining = deadline - Date.now();

  if (remaining <= 0) {
    throw new OutboundError(`Web search timed out after ${SEARCH_TIMEOUT_MS / 1000} s`);
  }

  try {
    return await fetchSearxng(url, remaining);
  } catch (error) {
    throw searxngFetchError(error);
  }
};

export const searchSearxng = async (
  baseUrl: string,
  query: string,
  limit: number,
): Promise<SearchResult[]> => {
  const url = searxngEndpoint(baseUrl, query);
  const response = await fetchSearxngWithRetry(url);

  if (response.status !== 200) {
    await response.body?.cancel().catch(() => undefined);

    if (response.status === 403) {
      logger.warn(
        { host: url.host, status: response.status },
        'SearXNG refused JSON search; enable json under search.formats in settings.yml',
      );
    }

    throw new OutboundError(`Web search failed (${response.status})`);
  }

  const parsed = SearxngResponse.safeParse(
    parseJson(await readCappedText(response, API_MAX_BYTES)),
  );

  if (!parsed.success) throw new OutboundError('Unexpected web search response');

  if (!parsed.data.results.length && parsed.data.unresponsive_engines?.length) {
    logger.warn(
      { host: url.host, unresponsiveEngines: parsed.data.unresponsive_engines.length },
      'SearXNG returned no results with unresponsive upstream engines',
    );
  }

  return normalizeResults(
    parsed.data.results.map((item) => ({
      title: item.title,
      url: item.url,
      snippet: item.content,
    })),
    limit,
  );
};

const targetOf = (href: string) => {
  const link = new URL(href, 'https://duckduckgo.com');
  const target = link.pathname === '/l/' ? link.searchParams.get('uddg') : link.href;

  return target && /^https?:\/\//.test(target) ? target : null;
};

const resultsIn = (html: string, limit: number) => {
  const $ = load(html);

  return $('.result:not(.result--ad)')
    .toArray()
    .flatMap((result): SearchResult[] => {
      const link = $(result).find('.result__a').first();
      const url = targetOf(link.attr('href') ?? '');

      if (!url) return [];

      return [
        {
          title: cleanSearchText(link.text()),
          url,
          snippet: cleanSearchText($(result).find('.result__snippet').text()),
        },
      ];
    })
    .slice(0, limit);
};

const requestSearchApi = async (
  url: string,
  request: Pick<OutboundRequest, 'method' | 'body' | 'headers'>,
) => {
  try {
    return await requestOutbound(url, {
      ...request,
      timeoutMs: SEARCH_TIMEOUT_MS,
      maxBytes: API_MAX_BYTES,
      overflow: 'fail',
    });
  } catch (error) {
    if (error instanceof OutboundError) throw error;

    if (error instanceof Error && 'code' in error) {
      throw new OutboundError(error.message || 'Web search service could not be reached');
    }

    throw error;
  }
};

export const searchTavily = async (
  apiKey: string,
  query: string,
  limit: number,
): Promise<SearchResult[]> => {
  const answer = await requestSearchApi(config.web.tavilyUrl, {
    method: 'POST',
    body: JSON.stringify({ query, max_results: limit, search_depth: 'basic' }),
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
  });

  if (answer.status !== 200) throw new OutboundError(`Web search failed (${answer.status})`);

  const parsed = TavilyResponse.safeParse(parseJson(answer.body.toString()));

  if (!parsed.success) throw new OutboundError('Unexpected web search response');

  return normalizeResults(
    parsed.data.results.map((item) => ({
      title: item.title,
      url: item.url,
      snippet: item.content,
    })),
    limit,
  );
};

export const searchBrave = async (
  apiKey: string,
  query: string,
  limit: number,
): Promise<SearchResult[]> => {
  const url = new URL(config.web.braveUrl);

  url.searchParams.set('q', query);
  url.searchParams.set('count', String(limit));

  const answer = await requestSearchApi(url.href, {
    method: 'GET',
    body: '',
    headers: { accept: 'application/json', 'x-subscription-token': apiKey },
  });

  if (answer.status !== 200) throw new OutboundError(`Web search failed (${answer.status})`);

  const parsed = BraveResponse.safeParse(parseJson(answer.body.toString()));

  if (!parsed.success) throw new OutboundError('Unexpected web search response');

  return normalizeResults(
    (parsed.data.web?.results ?? []).map((item) => ({
      title: item.title,
      url: item.url,
      snippet: item.description,
    })),
    limit,
  );
};

const searchPage = async (query: string) => {
  const url = new URL(config.web.searchUrl);

  url.searchParams.set('q', query);
  url.searchParams.set('kl', 'wt-wt');

  const page = await getPage(url.href, { accept: 'text/html', userAgent: BROWSER });

  return page.status === 200 ? page.text() : null;
};

export const searchDuckDuckGo = async (query: string, limit: number): Promise<SearchResult[]> => {
  const html = (await searchPage(query)) ?? (await sleep(RETRY_MS).then(() => searchPage(query)));

  if (html === null) throw new OutboundError('The search engine is busy; try again in a minute');

  return resultsIn(html, limit);
};
