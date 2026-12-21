import {
  caller,
  chatBridges,
  chatChannels,
  type Db,
  integrationConnections,
  integrationSubscriptions,
  newId,
  requestOrgId,
  withOrg,
} from '@erxes/core-db';
import { CHAT_BRIDGE_PROVIDERS } from '@erxes/core-db/enums';
import { and, asc, eq, getTableColumns, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { wholeList } from '~/lib/keyset';
import { recordAudit } from '~/modules/audit/audit.service';
import { keyedOf } from '~/modules/integrations/registry';
import { connectionKeys } from '~/modules/integrations/subscriptionState';
import {
  CHAT_TRIGGER,
  refreshSubscriptions,
  subscriptionFor,
} from '~/modules/integrations/subscriptions';
import { hookUrl } from '~/modules/integrations/subscriptionSync';
import { managedChannel } from '../channelRows';
import type { ChatInputs } from '../inputs';
import { isMemberIn } from '../members.service';
import { systemLine } from '../systemLines';
import { DRIVERS, type Provider, refusalOf } from './senders';

type Inputs = ChatInputs<'chatBridges'>;

type Bridge = typeof chatBridges.$inferSelect;

/** The apps where the member pastes the address messages come in at; core points the others. */
const PASTED = new Set<Provider>(['slack', 'webhook']);

const isProvider = (key: string): key is Provider => CHAT_BRIDGE_PROVIDERS.some((p) => p === key);

const selectBridges = (client: Db, where: SQL | undefined) =>
  client
    .select({
      ...getTableColumns(chatBridges),
      connectionName: integrationConnections.name,
      channelName: chatChannels.name,
      inboundStatus: integrationSubscriptions.status,
      inboundError: integrationSubscriptions.lastError,
    })
    .from(chatBridges)
    .innerJoin(integrationConnections, eq(integrationConnections.id, chatBridges.connectionId))
    .innerJoin(chatChannels, eq(chatChannels.id, chatBridges.channelId))
    .leftJoin(integrationSubscriptions, eq(integrationSubscriptions.id, chatBridges.subscriptionId))
    .where(where);

type Row = Awaited<ReturnType<typeof selectBridges>>[number];

const shown = async (client: Db, row: Row) => ({
  ...row,
  inboundUrl:
    row.subscriptionId && PASTED.has(row.provider)
      ? await hookUrl(client, row.subscriptionId)
      : null,
});

const bridgeById = async (client: Db, id: string) => {
  const [row] = await selectBridges(client, eq(chatBridges.id, id)).limit(1);

  if (!row) throw fail('NOT_FOUND', 'Bridge not found');

  return shown(client, row);
};

/** A bridge of a channel the caller runs. */
const managedBridge = async (client: Db, id: string) => {
  const [bridge] = await client.select().from(chatBridges).where(eq(chatBridges.id, id)).limit(1);

  if (!bridge) throw fail('NOT_FOUND', 'Bridge not found');

  await managedChannel(client, bridge.channelId, { archivedOk: true });

  return bridge;
};

/** The organisation's own connections (not a member's personal one) a channel can bridge through. */
const bridgeable = and(
  inArray(integrationConnections.key, [...CHAT_BRIDGE_PROVIDERS]),
  eq(integrationConnections.status, 'active'),
  isNull(integrationConnections.ownerId),
);

export const listConnections = async (client: Db) => ({
  data: (
    await client
      .select({
        id: integrationConnections.id,
        provider: integrationConnections.key,
        name: integrationConnections.name,
      })
      .from(integrationConnections)
      .where(bridgeable)
      .orderBy(asc(integrationConnections.key), asc(integrationConnections.name))
  ).flatMap((row) => (isProvider(row.provider) ? [{ ...row, provider: row.provider }] : [])),
});

export const listBridges = async (client: Db, channelId: string) => {
  await managedChannel(client, channelId, { archivedOk: true });

  const rows = await wholeList((limit) =>
    selectBridges(client, eq(chatBridges.channelId, channelId))
      .orderBy(asc(chatBridges.createdAt))
      .limit(limit),
  );

  return { data: await Promise.all(rows.map((row) => shown(client, row))) };
};

/** Every channel's bridges, failing ones first: Settings › Chat. */
export const bridgesOverview = async (client: Db) => {
  const rows = await wholeList((limit) =>
    selectBridges(client, undefined)
      .orderBy(
        sql`(${chatBridges.status} = 'failing' OR ${integrationSubscriptions.status} = 'broken') DESC`,
        asc(chatChannels.name),
        asc(chatBridges.createdAt),
      )
      .limit(limit),
  );

  return { data: await Promise.all(rows.map((row) => shown(client, row))) };
};

/** The connection's keys, opened, for one of the bridgeable integrations. */
const openConnection = async (tx: Db, connectionId: string) => {
  const [connection] = await tx
    .select({ key: integrationConnections.key })
    .from(integrationConnections)
    .where(and(eq(integrationConnections.id, connectionId), bridgeable))
    .limit(1);

  if (!connection || !isProvider(connection.key))
    throw fail('NOT_FOUND', 'Pick one of your Slack, Discord, Telegram or Webhook connections');

  return {
    provider: connection.key,
    keys: await connectionKeys(tx, keyedOf(connection.key), connectionId),
  };
};

/** Asks the app whether the connection reaches its channel; outside any transaction. */
const reach = async (provider: Provider, keys: unknown, externalChannelId: string | null) => {
  if (provider !== 'webhook' && !externalChannelId)
    throw fail('BRIDGE_REFUSED', 'Say which channel or chat of the app to bridge', {
      reason: 'no channel',
    });

  await DRIVERS[provider].reach({ keys, externalChannelId }).catch((error: unknown) => {
    const reason = refusalOf(error);

    if (!reason) throw error;

    throw fail('BRIDGE_REFUSED', reason, { reason });
  });
};

const NOT_AN_ASKER = 'AI employees answer as an active person in this channel';

const assertAsker = async (tx: Db, channelId: string, asksAs: string | null | undefined) => {
  if (asksAs && !(await isMemberIn(tx, channelId, asksAs)))
    throw fail('INVALID_INPUT', NOT_AN_ASKER, {
      issues: [{ path: ['asksAs'], message: NOT_AN_ASKER }],
    });
};

const bringsIn = (bridge: Pick<Bridge, 'direction' | 'status'>) =>
  bridge.direction !== 'outbound' && bridge.status !== 'paused';

/**
 * Listens on the connection's subscription while the bridge brings messages in (made the first
 * time), and lets go of the old one's trigger otherwise.
 */
const follow = async (tx: Db, bridge: Bridge) => {
  const next = bringsIn(bridge)
    ? await subscriptionFor(tx, {
        kind: 'app',
        app: bridge.provider,
        trigger: CHAT_TRIGGER,
        connectionId: bridge.connectionId,
        params: {},
      })
    : bridge.subscriptionId;

  if (next !== bridge.subscriptionId)
    await tx.update(chatBridges).set({ subscriptionId: next }).where(eq(chatBridges.id, bridge.id));

  const touched = [...new Set([bridge.subscriptionId, next])].flatMap((id) => (id ? [id] : []));

  await refreshSubscriptions(tx, touched);
};

export const createBridge = async ({ channelId, connectionId, ...fields }: Inputs['create']) => {
  const orgId = requestOrgId();

  const opened = await withOrg(orgId, async (tx) => {
    const channel = await managedChannel(tx, channelId);

    if (channel.kind !== 'channel') throw fail('NOT_ALLOWED', 'Only channels are bridged');

    await assertAsker(tx, channelId, fields.asksAs);

    return openConnection(tx, connectionId);
  });

  const externalChannelId =
    opened.provider === 'webhook' ? null : (fields.externalChannelId ?? null);

  await reach(opened.provider, opened.keys, externalChannelId);

  return withOrg(orgId, async (tx) => {
    const [made] = await tx
      .insert(chatBridges)
      .values({
        ...fields,
        id: newId(),
        channelId,
        connectionId,
        provider: opened.provider,
        externalChannelId,
        createdBy: caller('user').userId,
      })
      .returning();

    if (!made) throw new Error('the bridge was not saved');

    await follow(tx, made);
    await systemLine(tx, channelId, 'bridged', { body: opened.provider });
    await recordAudit(tx, {
      action: 'chat_bridge.created',
      targetType: 'chat_bridge',
      targetId: made.id,
      targetLabel: fields.name,
      metadata: { provider: opened.provider, channelId, connectionId },
    });

    return bridgeById(tx, made.id);
  });
};

export const updateBridge = async ({ id, ...changes }: Inputs['update']) => {
  const orgId = requestOrgId();

  const { bridge, keys } = await withOrg(orgId, async (tx) => {
    const found = await managedBridge(tx, id);

    await assertAsker(tx, found.channelId, changes.asksAs);

    const reachTo =
      changes.externalChannelId && changes.externalChannelId !== found.externalChannelId;

    return {
      bridge: found,
      keys: reachTo ? (await openConnection(tx, found.connectionId)).keys : null,
    };
  });

  if (keys && bridge.provider !== 'webhook')
    await reach(bridge.provider, keys, changes.externalChannelId ?? null);

  return withOrg(orgId, async (tx) => {
    const [next] = await tx
      .update(chatBridges)
      .set({
        ...changes,
        ...(bridge.provider === 'webhook' ? { externalChannelId: null } : {}),
        ...(changes.status === 'active' ? { lastError: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(chatBridges.id, id))
      .returning();

    if (next) await follow(tx, next);

    await recordAudit(tx, {
      action: 'chat_bridge.updated',
      targetType: 'chat_bridge',
      targetId: id,
      targetLabel: changes.name ?? bridge.name,
      metadata: { changed: Object.keys(changes) },
    });

    return bridgeById(tx, id);
  });
};

export const removeBridge = (id: string) =>
  withOrg(requestOrgId(), async (tx) => {
    const found = await managedBridge(tx, id);

    await tx.delete(chatBridges).where(eq(chatBridges.id, id));

    if (found.subscriptionId) await refreshSubscriptions(tx, [found.subscriptionId]);

    await systemLine(tx, found.channelId, 'unbridged', { body: found.provider });
    await recordAudit(tx, {
      action: 'chat_bridge.deleted',
      targetType: 'chat_bridge',
      targetId: id,
      targetLabel: found.name,
    });

    return { ok: true as const };
  });

export const testBridge = async (id: string) => {
  const { bridge, keys } = await withOrg(requestOrgId(), async (tx) => {
    const found = await managedBridge(tx, id);

    return { bridge: found, keys: (await openConnection(tx, found.connectionId)).keys };
  });

  if (bridge.direction === 'inbound')
    throw fail('BRIDGE_REFUSED', 'This bridge only brings messages in', { reason: 'inbound only' });

  await DRIVERS[bridge.provider]
    .send(
      { keys, externalChannelId: bridge.externalChannelId },
      {
        text: 'erxes is connected: messages from this channel will show here.',
        name: 'erxes',
        avatarUrl: null,
        replyTo: null,
        threadExternalId: null,
        files: [],
        notedFiles: [],
        links: [],
      },
    )
    .catch((error: unknown) => {
      const reason = refusalOf(error);

      if (!reason) throw error;

      throw fail('BRIDGE_REFUSED', reason, { reason });
    });

  return { ok: true as const };
};

/** The connection's keys for a bridge, to send over it. */
export const bridgeKeys = (tx: Db, bridge: Pick<Bridge, 'connectionId'>) =>
  openConnection(tx, bridge.connectionId);
