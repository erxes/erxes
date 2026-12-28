import { MODEL_PROVIDERS, type ModelClient } from '@erxes/integrations/server';
import { type AssistantProvider, BuiltinAssistantProvider } from '@erxes/core-contract';
import {
  agents,
  currentScope,
  type Db,
  integrationConnections,
  requestOrgId,
  users,
} from '@erxes/core-db';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { config } from '~/config';
import type { CustomProvider } from '~/envFields';
import { hmacSha256 } from '~/lib/crypto';
import { wholeList } from '~/lib/keyset';
import { logger } from '~/logger';
import type { UsedBy } from '~/modules/agents/agent';
import { type OrgScope, ownFirst, pickable } from '~/modules/integrations/scopes';
import {
  clientOf,
  type ConnectionRow,
  connectionsWithSecret,
} from '~/modules/integrations/connections';
import { keyedProviders, offers, platformManaged } from './providers';

const log = logger.child({ component: 'assistant' });

export type ProviderKey = Pick<ModelClient, 'apiKey' | 'baseUrl' | 'modelsUrl' | 'headers'> & {
  provider: AssistantProvider;
};

export interface ConnectedProvider {
  provider: AssistantProvider;
  key: ProviderKey | null;
}

const activeRows = (client: Db, keyed: BuiltinAssistantProvider[], scope?: OrgScope) =>
  wholeList((limit) =>
    connectionsWithSecret(
      client,
      and(
        inArray(integrationConnections.key, keyed),
        eq(integrationConnections.status, 'active'),
        pickable(scope),
      ),
    )
      .orderBy(ownFirst, asc(integrationConnections.createdAt), asc(integrationConnections.id))
      .limit(limit),
  );

const opened = async (
  client: Db,
  provider: BuiltinAssistantProvider,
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

interface KeyOptions {
  actorUserId?: string | null | undefined;
  usedBy?: UsedBy | undefined;
}

interface ProviderOptions extends KeyOptions {
  /** `org` leaves out the caller's personal connections, which an AI employee can't run on. */
  scope?: OrgScope | undefined;
}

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

type ErxesAiRan = { s: UsedBy['source']; a?: string; an?: string };

const AGENT_NAME_MAX = 80;

const erxesAiRan = async (client: Db, usedBy?: UsedBy): Promise<ErxesAiRan | null> => {
  if (!usedBy) return null;

  if (usedBy.source === 'assistant') return { s: usedBy.source };

  if (usedBy.source === 'plugin_agent')
    return { s: usedBy.source, a: `${usedBy.plugin}.${usedBy.agentKey}` };

  const [agent] = await client
    .select({ name: agents.name })
    .from(agents)
    .where(eq(agents.id, usedBy.agentId))
    .limit(1);

  const an = agent?.name.trim().slice(0, AGENT_NAME_MAX) || undefined;

  return { s: usedBy.source, a: usedBy.agentId, ...(an ? { an } : {}) };
};

const erxesAiKey = (
  orgId: string,
  token: string,
  claims: Partial<ErxesAiActor & ErxesAiRan> | null,
): ProviderKey => {
  const payload = claims ? Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url') : null;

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

/** The key the platform takes for this workspace, signed for who uses it; null when there is none. */
export const erxesAiKeyFor = async (
  client: Db,
  orgId: string,
  options?: KeyOptions,
): Promise<ProviderKey | null> => {
  const token = config.saas.platformToken;

  if (!offers('erxes') || !platformManaged('erxes') || !token) return null;

  const actor = await erxesAiActor(client, options?.actorUserId);
  const ran = await erxesAiRan(client, options?.usedBy);
  const claims = actor || ran ? { ...actor, ...ran } : null;

  return erxesAiKey(orgId, token, claims);
};

const erxesAi = async (client: Db, options?: KeyOptions): Promise<ConnectedProvider[]> => {
  const key = await erxesAiKeyFor(client, requestOrgId(), options);

  return key ? [{ provider: 'erxes', key }] : [];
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

/** The providers this deployment offers that the caller, or with `scope` org anyone, can run on now. */
export const connectedProviders = async (client: Db, options?: ProviderOptions) => {
  const keyed = keyedProviders();
  const rows = keyed.length ? await activeRows(client, keyed, options?.scope) : [];
  const seen = new Set<BuiltinAssistantProvider>();

  const firsts = rows.flatMap((row) => {
    const provider = BuiltinAssistantProvider.parse(row.key);

    if (seen.has(provider)) return [];

    seen.add(provider);

    return [{ provider, row }];
  });

  const own = await Promise.all(firsts.map(({ provider, row }) => opened(client, provider, row)));

  return [...(await erxesAi(client, options)), ...own, ...custom()];
};
