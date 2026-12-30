import { openScope } from '@erxes/core-db';
import { config } from '~/config';
import { OutboundError } from '~/lib/outbound';
import { singleFlight } from '~/lib/singleFlight';
import { workerGate } from '~/lib/workers';
import { logger } from '~/logger';
import {
  cleanSearchText,
  SEARCH_TIMEOUT_MS,
  searchBrave,
  searchDuckDuckGo,
  searchSearxng,
  searchTavily,
  type SearchResult,
} from './searchProviders';

interface CachedSearch {
  until: number;
  fetchedLimit: number;
  results: SearchResult[];
}

interface SearchProvider {
  name: 'searxng' | 'tavily' | 'brave';
  scope: string;
  search: (query: string, limit: number) => Promise<SearchResult[]>;
}

const CACHE_TTL_MS = 15 * 60_000;

const CACHE_MAX_ENTRIES = 500;

const CACHE_FETCH_LIMIT = 10;

const SEARCH_CONCURRENCY = 6;

const SEARCH_QUEUE = 24;

const BUSY_MESSAGE = 'The search engine is busy; try again in a minute';

const cache = new Map<string, CachedSearch>();

const dedupe = singleFlight<SearchResult[]>();

const gate = workerGate(SEARCH_CONCURRENCY, SEARCH_QUEUE);

const readCache = (key: string, limit: number, now: number) => {
  const entry = cache.get(key);

  if (!entry) return null;

  if (entry.until <= now) {
    cache.delete(key);

    return null;
  }

  if (entry.fetchedLimit < limit) return null;

  // Refresh insertion order so eviction drops the least recently used entry.
  cache.delete(key);
  cache.set(key, entry);

  return entry.results.slice(0, limit);
};

const writeCache = (key: string, fetchedLimit: number, results: SearchResult[], now: number) => {
  if (!results.length) return;

  cache.delete(key);

  if (cache.size >= CACHE_MAX_ENTRIES) {
    for (const [entryKey, entry] of cache) {
      if (entry.until <= now) cache.delete(entryKey);
    }

    for (const entryKey of cache.keys()) {
      if (cache.size < CACHE_MAX_ENTRIES) break;

      cache.delete(entryKey);
    }
  }

  cache.set(key, { until: now + CACHE_TTL_MS, fetchedLimit, results });
};

const withSearchGate = async <T>(run: () => Promise<T>): Promise<T> => {
  const acquired = await gate.acquire(AbortSignal.timeout(SEARCH_TIMEOUT_MS));

  if (acquired !== 'granted') throw new OutboundError(BUSY_MESSAGE);

  try {
    return await run();
  } finally {
    gate.release();
  }
};

const configuredProviders = (): SearchProvider[] => {
  const providers: SearchProvider[] = [];

  if (config.web.searxngUrl) {
    const baseUrl = config.web.searxngUrl;

    providers.push({
      name: 'searxng',
      scope: `searxng:${baseUrl}`,
      search: (query, limit) => searchSearxng(baseUrl, query, limit),
    });
  }

  if (config.web.tavilyApiKey) {
    const apiKey = config.web.tavilyApiKey;

    providers.push({
      name: 'tavily',
      scope: `tavily:${config.web.tavilyUrl}`,
      search: (query, limit) => searchTavily(apiKey, query, limit),
    });
  }

  if (config.web.braveApiKey) {
    const apiKey = config.web.braveApiKey;

    providers.push({
      name: 'brave',
      scope: `brave:${config.web.braveUrl}`,
      search: (query, limit) => searchBrave(apiKey, query, limit),
    });
  }

  return providers;
};

const runProviders = async (
  providers: readonly SearchProvider[],
  index: number,
  query: string,
  limit: number,
): Promise<SearchResult[]> => {
  const current = providers[index];

  if (!current) return [];

  const next = providers[index + 1];

  try {
    const results = await current.search(query, limit);

    if (results.length || !next) return results;

    logger.warn(
      { provider: current.name, fallback: next.name },
      'Web search provider returned no results; trying fallback',
    );
  } catch (error) {
    if (!next || !(error instanceof OutboundError)) throw error;

    logger.warn(
      { provider: current.name, fallback: next.name, reason: error.message },
      'Web search provider failed; trying fallback',
    );
  }

  return runProviders(providers, index + 1, query, limit);
};

export const searchWeb = async (query: string, limit: number) => {
  if (openScope()) {
    throw new Error(
      'An outbound call was made inside a database transaction; call out after it ends',
    );
  }

  const cleaned = cleanSearchText(query);
  const providers = configuredProviders();

  const scope = providers.length
    ? providers.map((provider) => provider.scope).join('|')
    : `ddg:${config.web.searchUrl}`;

  const cacheKey = `${scope}\0${cleaned.toLowerCase()}`;
  const hit = readCache(cacheKey, limit, Date.now());

  if (hit) return hit;

  const fetchLimit = Math.max(limit, CACHE_FETCH_LIMIT);
  const flightKey = `${cacheKey}\0${fetchLimit}`;

  const results = await dedupe(flightKey, () =>
    withSearchGate(async () => {
      const again = readCache(cacheKey, fetchLimit, Date.now());

      if (again) return again;

      const fresh = providers.length
        ? await runProviders(providers, 0, cleaned, fetchLimit)
        : await searchDuckDuckGo(cleaned, fetchLimit);

      writeCache(cacheKey, fetchLimit, fresh, Date.now());

      return fresh;
    }),
  );

  return results.slice(0, limit);
};
