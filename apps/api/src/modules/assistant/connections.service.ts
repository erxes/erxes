import type { AssistantProvider } from '@erxes/core-contract';
import { type Db, openScope } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { sha256 } from '~/lib/crypto';
import type { UsedBy } from '~/modules/agents/agent';
import type { OrgScope } from '~/modules/integrations/scopes';
import { type ConnectedProvider, connectedProviders, type ProviderKey } from './connectedProviders';
import { isModelSelectionLocked } from './locked';
import { buildModelCatalog } from './modelCatalog';
import { fetchProviderModels } from './providerModels';
import {
  defaultModelOf,
  noConnection,
  offers,
  platformManaged,
  providerLabel,
  unreadableKey,
} from './providers';
import { getSettings } from './settings.service';

const usable = (connected: ConnectedProvider | undefined) => {
  if (!connected) throw fail('ASSISTANT_NO_CONNECTION', noConnection());

  if (!connected.key) throw fail('ASSISTANT_KEY_UNREADABLE', unreadableKey(connected.provider));

  return connected.key;
};

const LISTING_TTL_MS = 60_000;
const LISTING_LIMIT = 128;

const listings = new Map<string, { until: number; ids: string[] }>();

const listingKey = (key: ProviderKey) => {
  // A platform-signed key carries the member and run after the workspace; the listing is the workspace's.
  const token = platformManaged(key.provider)
    ? (key.apiKey.split('.')[0] ?? key.apiKey)
    : key.apiKey;

  return sha256(`${key.modelsUrl}\n${token}`);
};

const pruneListings = (now: number) => {
  for (const [cacheKey, cached] of listings) {
    if (cached.until <= now) listings.delete(cacheKey);
  }

  for (const cacheKey of listings.keys()) {
    if (listings.size < LISTING_LIMIT) return;

    listings.delete(cacheKey);
  }
};

const servedChatIds = async (key: ProviderKey, model: string) => {
  const cacheKey = listingKey(key);
  const now = Date.now();

  pruneListings(now);

  const cached = listings.get(cacheKey);

  if (cached) return cached.ids;

  const listing = await fetchProviderModels(key);

  if (listing.error !== null) return [];

  const ids = buildModelCatalog(key.provider, listing.entries, [model]).map(({ id }) => id);

  if (ids.length) listings.set(cacheKey, { until: now + LISTING_TTL_MS, ids });

  return ids;
};

export const resolveGatewayModel = async (key: ProviderKey, model: string) => {
  if (openScope()) {
    throw new Error('The gateway model was looked up inside a database transaction');
  }

  if (key.provider !== 'erxes' || model !== defaultModelOf(key.provider)) return model;

  const ids = await servedChatIds(key, model);
  const [first] = ids;

  return first && !ids.includes(model) ? first : model;
};

export const withServedModel = async <K extends ProviderKey & { model: string }>(key: K) => ({
  ...key,
  model: await resolveGatewayModel(key, key.model),
});

type Asked = {
  provider?: AssistantProvider | undefined;
  model?: string | undefined;
  actorUserId?: string | null | undefined;
  usedBy?: UsedBy | undefined;
  scope?: OrgScope | undefined;
};

/**
 * The connection and model a run asks for, else the organisation's default provider and model;
 * no connection when that provider isn't connected. A provider this deployment doesn't offer,
 * with its model, counts as not asked.
 */
export const chosenModel = async (client: Db, asked: Asked = {}) => {
  const connected = await connectedProviders(client, {
    actorUserId: asked.actorUserId,
    usedBy: asked.usedBy,
    scope: asked.scope,
  });

  const settings = await getSettings(client);

  const offered =
    isModelSelectionLocked() || (asked.provider && !offers(asked.provider)) ? {} : asked;

  const byDefault = connected.find((entry) => entry.provider === settings.defaultProvider);
  const provider = offered.provider ?? (byDefault ?? connected[0])?.provider;

  const fallback =
    provider && provider === settings.defaultProvider && settings.defaultModel
      ? settings.defaultModel
      : provider && defaultModelOf(provider);

  const connection = connected.find((entry) => entry.provider === provider);

  return { connection, model: offered.model ?? fallback };
};

export const modelKey = async (client: Db, asked: Asked = {}) => {
  const { connection, model } = await chosenModel(client, asked);
  const key = usable(connection);
  const picked = model ?? defaultModelOf(key.provider);

  if (!picked) {
    throw fail(
      'ASSISTANT_NO_CONNECTION',
      `Pick a ${providerLabel(key.provider)} model in Settings › Assistant`,
    );
  }

  return { ...key, model: picked };
};

export const pickedModelKey = async (client: Db, asked: Asked) => {
  if (asked.provider && !offers(asked.provider)) {
    throw fail(
      'ASSISTANT_NO_CONNECTION',
      `${providerLabel(asked.provider)} is not offered on this server. Pick another model.`,
    );
  }

  return modelKey(client, asked);
};
