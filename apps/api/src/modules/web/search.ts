import { setTimeout as sleep } from 'node:timers/promises';
import { load } from 'cheerio';
import { z } from 'zod';
import { config } from '~/config';
import { OutboundError, requestOutbound } from '~/lib/outbound';
import { BROWSER, getPage } from './getPage';

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

const RETRY_MS = 1500;

const API_TIMEOUT_MS = 15_000;

const API_MAX_BYTES = 1_000_000;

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

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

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
          title: clean(link.text()),
          url,
          snippet: clean($(result).find('.result__snippet').text()),
        },
      ];
    })
    .slice(0, limit);
};

const searchTavily = async (
  apiKey: string,
  query: string,
  limit: number,
): Promise<SearchResult[]> => {
  const answer = await requestOutbound(config.web.tavilyUrl, {
    method: 'POST',
    body: JSON.stringify({ query, max_results: limit, search_depth: 'basic' }),
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    timeoutMs: API_TIMEOUT_MS,
    maxBytes: API_MAX_BYTES,
    overflow: 'fail',
  });

  if (answer.status !== 200) throw new OutboundError(`Web search failed (${answer.status})`);

  const parsed = TavilyResponse.safeParse(JSON.parse(answer.body.toString()));

  if (!parsed.success) throw new OutboundError('Unexpected web search response');

  return parsed.data.results.slice(0, limit).map((item) => ({
    title: clean(item.title),
    url: item.url,
    snippet: clean(item.content),
  }));
};

const searchBrave = async (
  apiKey: string,
  query: string,
  limit: number,
): Promise<SearchResult[]> => {
  const url = new URL(config.web.braveUrl);

  url.searchParams.set('q', query);
  url.searchParams.set('count', String(limit));

  const answer = await requestOutbound(url.href, {
    method: 'GET',
    body: '',
    headers: { accept: 'application/json', 'x-subscription-token': apiKey },
    timeoutMs: API_TIMEOUT_MS,
    maxBytes: API_MAX_BYTES,
    overflow: 'fail',
  });

  if (answer.status !== 200) throw new OutboundError(`Web search failed (${answer.status})`);

  const parsed = BraveResponse.safeParse(JSON.parse(answer.body.toString()));

  if (!parsed.success) throw new OutboundError('Unexpected web search response');

  return (parsed.data.web?.results ?? []).slice(0, limit).map((item) => ({
    title: clean(item.title),
    url: item.url,
    snippet: clean(item.description),
  }));
};

const searchPage = async (query: string) => {
  const url = new URL(config.web.searchUrl);

  url.searchParams.set('q', query);
  url.searchParams.set('kl', 'wt-wt');

  const page = await getPage(url.href, { accept: 'text/html', userAgent: BROWSER });

  return page.status === 200 ? page.text() : null;
};

export const searchWeb = async (query: string, limit: number) => {
  if (config.web.tavilyApiKey) return searchTavily(config.web.tavilyApiKey, query, limit);

  if (config.web.braveApiKey) return searchBrave(config.web.braveApiKey, query, limit);

  const html = (await searchPage(query)) ?? (await sleep(RETRY_MS).then(() => searchPage(query)));

  if (html === null) throw new OutboundError('The search engine is busy; try again in a minute');

  return resultsIn(html, limit);
};
