import { type Db, requestOrgId, withOrg } from '@erxes/core-db';
import { type ConnectedProvider, connectedProviders, type ProviderKey } from './connectedProviders';
import { buildModelCatalog, documentedModels, hasFixedCatalog } from './modelCatalog';
import { modelDisplayName, modelThinking } from './modelThinking';
import { fetchProviderModels } from './providerModels';
import { customProviderOf, defaultModelOf, providerLabel, unreadableKey } from './providers';

const configuredModels = (provider: string) => {
  const custom = customProviderOf(provider);

  return custom
    ? [...custom.models, ...(custom.defaultModel ? [custom.defaultModel] : [])].map((id) => ({
        id,
      }))
    : [];
};

const providerModels = async ({ provider, key }: ConnectedProvider) => {
  const label = providerLabel(provider);

  if (!key) return { provider, label, models: [], error: unreadableKey(provider) };

  const listing = await fetchProviderModels(key);
  const configured = configuredModels(provider);
  const fixed = hasFixedCatalog(provider);

  if (listing.error !== null && !(fixed && listing.unsupported) && !configured.length) {
    return { provider, label, models: [], error: listing.error };
  }

  const preferred = defaultModelOf(provider);

  const catalog = buildModelCatalog(
    provider,
    [...listing.entries, ...documentedModels(provider), ...configured],
    [...(preferred ? [preferred] : []), ...configured.map(({ id }) => id)],
  );

  return {
    provider,
    label,
    error: null,
    models: catalog.map((model) => ({
      ...model,
      name: modelDisplayName(provider, model.id),
      thinking: modelThinking(provider, model.id),
    })),
  };
};

export const listProviders = async (client: Db) => ({
  data: (await connectedProviders(client)).map(({ provider }) => ({
    provider,
    label: providerLabel(provider),
  })),
});

export const listModels = async () => {
  const connected = await withOrg(requestOrgId(), (tx) => connectedProviders(tx));

  return { data: await Promise.all(connected.map(providerModels)) };
};

export const runnableKey = async (key: ProviderKey, wanted: string[]) => {
  if (!customProviderOf(key.provider)) return key;

  const listing = await fetchProviderModels(key);

  return { ...key, models: [...listing.entries.map((entry) => entry.id), ...wanted] };
};
