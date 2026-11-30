import { MODEL_PROVIDERS, type ModelClient } from '@erxes/integrations/server';
import { AssistantProvider } from '@erxes/core-contract';
import { type Db, integrationConnections, requestOrgId } from '@erxes/core-db';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { config } from '~/config';
import { hmacSha256 } from '~/lib/crypto';
import { wholeList } from '~/lib/keyset';
import { logger } from '~/logger';
import { ownFirst, pickable } from '~/modules/integrations/scopes';
import {
  clientOf,
  type ConnectionRow,
  connectionsWithSecret,
} from '~/modules/integrations/connections';

const log = logger.child({ component: 'assistant' });

export type ProviderKey = Pick<ModelClient, 'apiKey' | 'baseUrl' | 'modelsUrl' | 'headers'> & {
  provider: AssistantProvider;
};

export interface ConnectedProvider {
  provider: AssistantProvider;
  key: ProviderKey | null;
}

const KeyedProvider = AssistantProvider.exclude(['erxes']);

type KeyedProvider = z.infer<typeof KeyedProvider>;

const activeRows = (client: Db) =>
  wholeList((limit) =>
    connectionsWithSecret(
      client,
      and(
        inArray(integrationConnections.key, KeyedProvider.options),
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

const erxesAiKey = (orgId: string, token: string): ProviderKey => {
  const apiKey = `ai_${orgId}.${hmacSha256(token, `erxes-ai:${orgId}`, 'base64url')}`;
  const baseUrl = config.assistant.endpoints.erxes ?? `${config.saas.platformUrl}/api/ai/v1`;

  return {
    provider: 'erxes',
    apiKey,
    baseUrl,
    modelsUrl: `${baseUrl}/models`,
    headers: { Authorization: `Bearer ${apiKey}` },
  };
};

const erxesAi = (): ConnectedProvider[] => {
  const token = config.saas.platformToken;

  return config.saas.enabled && token
    ? [{ provider: 'erxes', key: erxesAiKey(requestOrgId(), token) }]
    : [];
};

export const connectedProviders = async (client: Db) => {
  const rows = await activeRows(client);
  const seen = new Set<KeyedProvider>();

  const firsts = rows.flatMap((row) => {
    const provider = KeyedProvider.parse(row.key);

    if (seen.has(provider)) return [];

    seen.add(provider);

    return [{ provider, row }];
  });

  const own = await Promise.all(firsts.map(({ provider, row }) => opened(client, provider, row)));

  return [...erxesAi(), ...own];
};
