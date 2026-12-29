import { type Db, requestOrgId, withOrg } from '@erxes/core-db';
import { type ConnectedProvider, connectedProviders } from './connectedProviders';
import {
  buildModelCatalog,
  documentedModels,
  hasFixedCatalog,
  type ProviderModelEntry,
} from './modelCatalog';
import type { OrgScope } from '~/modules/integrations/scopes';
import { modelDisplayName, modelThinking, NO_THINKING } from './modelThinking';
import { fetchProviderModels } from './providerModels';
import { isModelSelectionLocked, LOCKED_PUBLIC_ID, shownProvider } from './locked';
import { customProviderOf, defaultModelOf, providerLabel, unreadableKey } from './providers';

const configuredModels = (provider: string) => {
  const custom = customProviderOf(provider);

  return custom
    ? [...custom.models, ...(custom.defaultModel ? [custom.defaultModel] : [])].map((id) => ({
        id,
      }))
    : [];
};

const NOT_LISTED = { entries: [], error: null, unsupported: false } as const;

const lockedModels = (provider: string, label: string) => {
  const model = defaultModelOf(provider);

  return {
    provider: LOCKED_PUBLIC_ID,
    label,
    error: null,
    models: [
      {
        id: LOCKED_PUBLIC_ID,
        family: '',
        recommended: true,
        name: label,
        thinking: model ? modelThinking(provider, model) : NO_THINKING,
      },
    ],
  };
};

const shown = (provider: string, id: string) => ({
  name: modelDisplayName(provider, id),
  thinking: modelThinking(provider, id),
});

type Shown = ReturnType<typeof buildModelCatalog>[number] & ReturnType<typeof shown>;

const byOwner = (
  provider: string,
  label: string,
  models: Shown[],
  entries: readonly ProviderModelEntry[],
) => {
  const groups = new Map<string, { label: string; models: Shown[] }>();

  for (const model of models) {
    const entry = entries.find(({ id }) => id === model.id);

    const owner =
      !entry?.ownedBy || entry.ownedBy.toLowerCase() === label.toLowerCase()
        ? label
        : entry.ownedBy;

    const key = owner.toLowerCase();
    const item = { ...model, name: entry?.name ?? model.name };
    const existing = groups.get(key);

    if (existing) existing.models.push(item);
    else groups.set(key, { label: owner, models: [item] });
  }

  return [...groups.values()].map((group) => ({ provider, ...group, error: null }));
};

const providerModels = async ({ provider, key }: ConnectedProvider) => {
  const label = providerLabel(provider);

  if (!key) return { provider, label, models: [], error: unreadableKey(provider) };

  if (isModelSelectionLocked()) return lockedModels(provider, label);

  const discovers = customProviderOf(provider)?.discoverModels ?? true;
  const listing = discovers ? await fetchProviderModels(key) : NOT_LISTED;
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

  if (!catalog.length && customProviderOf(provider)) {
    return { provider, label, models: [], error: `${label} returned no models.` };
  }

  const models = catalog.map((model) => ({ ...model, ...shown(provider, model.id) }));

  if (provider === 'erxes' && models.length) {
    return byOwner(provider, label, models, listing.entries);
  }

  return { provider, label, error: null, models };
};

export const listProviders = async (client: Db) => ({
  data: (await connectedProviders(client)).map(({ provider }) => ({
    provider: shownProvider(provider),
    label: providerLabel(provider),
  })),
  locked: isModelSelectionLocked(),
});

export const listModels = async (scope?: OrgScope) => {
  const connected = await withOrg(requestOrgId(), (tx) => connectedProviders(tx, { scope }));

  return { data: (await Promise.all(connected.map(providerModels))).flat() };
};
