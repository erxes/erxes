import { MODEL_PROVIDERS, type ModelClient } from '@erxes/integrations/server';
import type { AssistantProvider } from '@erxes/core-contract';
import { currentScope, type Db, integrationConnections, requestOrgId, users } from '@erxes/core-db';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { config } from '~/config';
import type { CustomProvider } from '~/envFields';
import { hmacSha256 } from '~/lib/crypto';
import { wholeList } from '~/lib/keyset';
import { logger } from '~/logger';
import { ownFirst, pickable } from '~/modules/integrations/scopes';
import {
  clientOf,
  type ConnectionRow,
  connectionsWithSecret,
} from '~/modules/integrations/connections';
import { KeyedProvider, offers } from './providers';

const log = logger.child({ component: 'assistant' });

export type ProviderKey = Pick<ModelClient, 'apiKey' | 'baseUrl' | 'modelsUrl' | 'headers'> & {
  provider: AssistantProvider;
};

export interface ConnectedProvider {
  provider: AssistantProvider;
  key: ProviderKey | null;
}

const activeRows = (client: Db, keyed: KeyedProvider[]) =>
  wholeList((limit) =>
    connectionsWithSecret(
      client,
      and(
        inArray(integrationConnections.key, keyed),
        eq(integrationConnections.status, 'active'),
        pickable(),
      ),
    )
      .orderBy(ownFirst, asc(integrationConnections.createdAt), asc(integrationConnections.id))
      .limit(limit),
  );

const opened = async (
  client: Db,
  provider: KeyedProvider,
  row: ConnectionRow,
): Promise<ConnectedProvider> => {
  try {
    const key = await clientOf(client, MODEL_PROVIDERS[provider], row);

    return { provider, key: { ...key, provider } };
  } catch (error) {
    log.warn(
      { err: error, provider, connectionId: row.id },
      'assistant: an AI provider connection does not open',
    );

    return { provider, key: null };
  }
};

type ErxesAiActor = { u: string; e?: string; n?: string };

const erxesAiActor = async (
  client: Db,
  actorUserId?: string | null,
): Promise<ErxesAiActor | null> => {
  const who = currentScope()?.caller;

  const userId =
    actorUserId !== undefined
      ? actorUserId
      : who?.type === 'user'
        ? (who.onBehalfOf?.userId ?? who.userId)
        : null;

  if (!userId) return null;

  const [row] = await client
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      firstName: users.firstName,
      lastName: users.lastName,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const u = (row?.id ?? userId).trim().slice(0, 128);

  if (!u) return null;

  const e = row?.email?.trim().slice(0, 254) || undefined;

  const n =
    (
      row?.fullName?.trim() || [row?.firstName, row?.lastName].filter(Boolean).join(' ').trim()
    ).slice(0, 120) || undefined;

  return { u, ...(e ? { e } : {}), ...(n ? { n } : {}) };
};

const erxesAiKey = (orgId: string, token: string, actor: ErxesAiActor | null): ProviderKey => {
  const payload = actor ? Buffer.from(JSON.stringify(actor), 'utf8').toString('base64url') : null;

  const apiKey = payload
    ? `ai_${orgId}.${payload}.${hmacSha256(token, `erxes-ai:${orgId}.${payload}`, 'base64url')}`
    : `ai_${orgId}.${hmacSha256(token, `erxes-ai:${orgId}`, 'base64url')}`;

  const baseUrl = config.assistant.endpoints.erxes ?? `${config.saas.platformUrl}/api/ai/v1`;

  return {
    provider: 'erxes',
    apiKey,
    baseUrl,
    modelsUrl: `${baseUrl}/models`,
    headers: { Authorization: `Bearer ${apiKey}` },
  };
};

const erxesAi = async (client: Db, actorUserId?: string | null): Promise<ConnectedProvider[]> => {
  const token = config.saas.platformToken;

  if (!offers('erxes') || !token) return [];

  const actor = await erxesAiActor(client, actorUserId);

  return [{ provider: 'erxes', key: erxesAiKey(requestOrgId(), token, actor) }];
};

const customAuth = ({ api, apiKey }: CustomProvider): Record<string, string> => {
  if (!apiKey) return {};

  return api === 'anthropic-messages'
    ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
    : { Authorization: `Bearer ${apiKey}` };
};

const customKey = (custom: CustomProvider): ProviderKey => ({
  provider: custom.id,
  apiKey: custom.apiKey ?? '',
  baseUrl: custom.baseUrl,
  modelsUrl: `${custom.baseUrl}${custom.api === 'anthropic-messages' ? '/v1/models' : '/models'}`,
  headers: { ...custom.headers, ...customAuth(custom) },
});

const custom = (): ConnectedProvider[] =>
  config.assistant.customProviders
    .filter((provider) => offers(provider.id))
    .map((provider) => ({ provider: provider.id, key: customKey(provider) }));

/** The providers this deployment offers that the organisation can run on now. */
export const connectedProviders = async (
  client: Db,
  options?: { actorUserId?: string | null | undefined },
) => {
  const keyed = KeyedProvider.options.filter(offers);
  const rows = keyed.length ? await activeRows(client, keyed) : [];
  const seen = new Set<KeyedProvider>();

  const firsts = rows.flatMap((row) => {
    const provider = KeyedProvider.parse(row.key);

    if (seen.has(provider)) return [];

    seen.add(provider);

    return [{ provider, row }];
  });

  const own = await Promise.all(firsts.map(({ provider, row }) => opened(client, provider, row)));

  return [...(await erxesAi(client, options?.actorUserId)), ...own, ...custom()];
};
