import type { AssistantProvider } from '@erxes/core-contract';
import { z } from 'zod';
import type { ProviderKey } from './connectedProviders';
import { type ProviderModelEntry } from './modelCatalog';
import {
  providerErrorMessage,
  providerLabel,
  rejectedKey,
  sanitizeProviderMessage,
} from './providers';

const Listing = z.object({
  data: z.array(
    z.looseObject({
      id: z.string().optional(),
      created: z.number().optional(),
      created_at: z.string().optional(),
      owned_by: z.string().optional(),
      name: z.string().optional(),
      supported_parameters: z.array(z.string()).optional(),
    }),
  ),
});

type ModelListing =
  | { entries: ProviderModelEntry[]; error: null; unsupported: false }
  | { entries: []; error: string; unsupported: boolean };

const failed = (error: string, unsupported = false): ModelListing => ({
  entries: [],
  error,
  unsupported,
});

const describeFailure = (
  provider: AssistantProvider,
  status: number,
  body: unknown,
  apiKey: string,
): ModelListing => {
  const label = providerLabel(provider);
  const detail = sanitizeProviderMessage(providerErrorMessage(body), apiKey);
  const said = detail ? ` ${label} said: "${detail}"` : '';

  if (/api\.model\.read|missing scopes?|insufficient permissions/i.test(detail)) {
    return failed(
      `This ${label} key can't list models (missing Models: Read permission). Type a model id to use it, or allow Models: Read for the key.`,
    );
  }

  if (status === 401) return failed(`${rejectedKey(provider)}${said}`);

  if (status === 403) return failed(`${label} refused to list models for this key (403).${said}`);

  if (status === 404 || status === 405) {
    return failed(`${label} has no model list endpoint (${status}).`, true);
  }

  if (status === 429)
    return failed(`${label} rate-limited the model list (429). Try again shortly.${said}`);

  return failed(`${label} could not list models (${status}).${said}`);
};

const createdOf = (entry: { created?: number; created_at?: string }) => {
  if (entry.created !== undefined) return entry.created;

  const time = entry.created_at ? Date.parse(entry.created_at) : Number.NaN;

  return Number.isNaN(time) ? undefined : Math.floor(time / 1000);
};

export const fetchProviderModels = async ({
  provider,
  apiKey,
  modelsUrl,
  headers,
}: ProviderKey): Promise<ModelListing> => {
  const response = await fetch(modelsUrl, {
    headers,
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);

  if (!response) return failed(`Could not reach ${providerLabel(provider)} to list models.`);

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) return describeFailure(provider, response.status, body, apiKey);

  const listing = Listing.safeParse(body);

  if (!listing.success)
    return failed(`${providerLabel(provider)} sent a model list we can't read.`);

  const entries = listing.data.data.flatMap((entry) => {
    const id = entry.id?.trim();
    const created = createdOf(entry);
    const ownedBy = entry.owned_by?.trim();
    const name = entry.name?.trim();

    if (!id) return [];

    const listed: ProviderModelEntry = { id };

    if (created !== undefined) listed.created = created;

    if (ownedBy) listed.ownedBy = ownedBy;

    if (name && name !== id) listed.name = name;

    if (entry.supported_parameters) listed.tools = entry.supported_parameters.includes('tools');

    return [listed];
  });

  return { entries, error: null, unsupported: false };
};
