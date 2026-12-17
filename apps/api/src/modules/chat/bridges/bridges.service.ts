import { caller, chatBridges, type Db, newId, requestOrgId, withOrg } from '@erxes/core-db';
import { asc, eq, getTableColumns, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { randomToken, sha256 } from '~/lib/crypto';
import { wholeList } from '~/lib/keyset';
import { logger } from '~/logger';
import { recordAudit } from '~/modules/audit/audit.service';
import { appLink } from '~/modules/email/email';
import { readSecret, saveSecret } from '~/modules/secrets/vault';
import { managedChannel } from '../channelRows';
import type { ChatInputs } from '../inputs';
import { systemLine } from '../systemLines';
import { type BridgeKeys, BridgeRefused, DRIVERS, type Provider } from './providers';

type Inputs = ChatInputs<'chatBridges'>;

const log = logger.child({ component: 'chat-bridges' });

const selectBridges = (client: Db) =>
  client
    .select({
      ...getTableColumns(chatBridges),
      hasSecret: sql<boolean>`${chatBridges.secretId} IS NOT NULL`,
      hasInboundSecret: sql<boolean>`${chatBridges.inboundSecretId} IS NOT NULL`,
    })
    .from(chatBridges);

const bridgeById = async (client: Db, id: string) => {
  const [row] = await selectBridges(client).where(eq(chatBridges.id, id)).limit(1);

  if (!row) throw fail('NOT_FOUND', 'Bridge not found');

  return row;
};

/** A bridge of a channel the caller runs. */
const managedBridge = async (client: Db, id: string) => {
  const bridge = await bridgeById(client, id);

  await managedChannel(client, bridge.channelId);

  return bridge;
};

export const listBridges = async (client: Db, channelId: string) => {
  await managedChannel(client, channelId, { archivedOk: true });

  return {
    data: await wholeList((limit) =>
      selectBridges(client)
        .where(eq(chatBridges.channelId, channelId))
        .orderBy(asc(chatBridges.createdAt))
        .limit(limit),
    ),
  };
};

const keysOf = async (
  client: Db,
  bridge: typeof chatBridges.$inferSelect,
): Promise<BridgeKeys> => ({
  secret: bridge.secretId ? await readSecret(client, bridge.secretId) : null,
  inboundSecret: bridge.inboundSecretId ? await readSecret(client, bridge.inboundSecretId) : null,
  externalChannelId: bridge.externalChannelId,
});

const refused = (error: unknown) => {
  if (error instanceof BridgeRefused)
    return fail('BRIDGE_REFUSED', error.message, { reason: error.message });

  return error;
};

/** Checks what the bridge needs for its direction, asking the app whether its tokens work. */
const verify = async (provider: Provider, direction: string, keys: BridgeKeys) => {
  const inbound = direction !== 'outbound';

  if (inbound && provider === 'slack' && !keys.inboundSecret)
    throw fail('BRIDGE_REFUSED', 'Slack needs its signing secret to bring messages in', {
      reason: 'no signing secret',
    });

  if (inbound && provider === 'discord' && (!keys.inboundSecret || !keys.externalChannelId))
    throw fail(
      'BRIDGE_REFUSED',
      'Discord needs a bot token and the channel id to bring messages in',
      {
        reason: 'no bot token or channel id',
      },
    );

  if (provider === 'webhook' && direction === 'inbound') return;

  await DRIVERS[provider].verify(keys).catch((error: unknown) => {
    throw refused(error);
  });
};

const inboundAddress = (client: Db, id: string, token: string) =>
  appLink(client, `/core/v1/chat/hooks/${id}/${token}`);

/** Points the app at the bridge (Telegram's webhook); a refusal marks the bridge failing. */
const connect = async (
  orgId: string,
  id: string,
  provider: Provider,
  keys: BridgeKeys,
  url: string,
) => {
  const connectTo = DRIVERS[provider].connect;

  if (!connectTo) return;

  try {
    await connectTo(keys, url);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'the app refused';

    await withOrg(orgId, (tx) =>
      tx
        .update(chatBridges)
        .set({ status: 'failing', lastError: reason })
        .where(eq(chatBridges.id, id)),
    );
  }
};

export const createBridge = async ({
  channelId,
  secret,
  inboundSecret,
  ...fields
}: Inputs['create']) => {
  const orgId = requestOrgId();
  const channel = await withOrg(orgId, (tx) => managedChannel(tx, channelId));

  if (channel.kind !== 'channel') throw fail('NOT_ALLOWED', 'Only channels are bridged');

  const keys = {
    secret: secret ?? null,
    inboundSecret: inboundSecret ?? null,
    externalChannelId: fields.externalChannelId ?? null,
  };

  await verify(fields.provider, fields.direction, keys);

  const id = newId();
  const token = randomToken(24);

  const { bridge, url } = await withOrg(orgId, async (tx) => {
    await tx.insert(chatBridges).values({
      ...fields,
      id,
      channelId,
      secretId: secret ? await saveSecret(tx, secret) : null,
      inboundSecretId: inboundSecret ? await saveSecret(tx, inboundSecret) : null,
      inboundTokenHash: sha256(token),
      createdBy: caller('user').userId,
    });
    await systemLine(tx, channelId, 'bridged', { body: fields.provider });
    await recordAudit(tx, {
      action: 'chat_bridge.created',
      targetType: 'chat_bridge',
      targetId: id,
      targetLabel: fields.name,
      metadata: { provider: fields.provider, channelId },
    });

    return { bridge: await bridgeById(tx, id), url: await inboundAddress(tx, id, token) };
  });

  if (fields.direction !== 'outbound') await connect(orgId, id, fields.provider, keys, url);

  return { ...(await withOrg(orgId, (tx) => bridgeById(tx, bridge.id))), inboundUrl: url };
};

export const updateBridge = async ({ id, secret, inboundSecret, ...changes }: Inputs['update']) => {
  const orgId = requestOrgId();

  const { bridge, keys } = await withOrg(orgId, async (tx) => {
    const found = await managedBridge(tx, id);

    return { bridge: found, keys: await keysOf(tx, found) };
  });

  const next = {
    secret: secret ?? keys.secret,
    inboundSecret: inboundSecret ?? keys.inboundSecret,
    externalChannelId: changes.externalChannelId ?? keys.externalChannelId,
  };

  if (secret || inboundSecret || changes.externalChannelId || changes.direction)
    await verify(bridge.provider, changes.direction ?? bridge.direction, next);

  return withOrg(orgId, async (tx) => {
    await tx
      .update(chatBridges)
      .set({
        ...changes,
        ...(secret ? { secretId: await saveSecret(tx, secret, bridge.secretId) } : {}),
        ...(inboundSecret
          ? { inboundSecretId: await saveSecret(tx, inboundSecret, bridge.inboundSecretId) }
          : {}),
        ...(changes.status === 'active' ? { lastError: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(chatBridges.id, id));
    await recordAudit(tx, {
      action: 'chat_bridge.updated',
      targetType: 'chat_bridge',
      targetId: id,
      targetLabel: changes.name ?? bridge.name,
      metadata: { changed: Object.keys({ ...changes, ...(secret ? { secret } : {}) }) },
    });

    return bridgeById(tx, id);
  });
};

export const rotateAddress = async (id: string) => {
  const orgId = requestOrgId();
  const token = randomToken(24);

  const { bridge, keys, url } = await withOrg(orgId, async (tx) => {
    const found = await managedBridge(tx, id);

    await tx
      .update(chatBridges)
      .set({ inboundTokenHash: sha256(token), updatedAt: new Date() })
      .where(eq(chatBridges.id, id));

    return {
      bridge: found,
      keys: await keysOf(tx, found),
      url: await inboundAddress(tx, id, token),
    };
  });

  if (bridge.direction !== 'outbound') await connect(orgId, id, bridge.provider, keys, url);

  return { ...(await withOrg(orgId, (tx) => bridgeById(tx, id))), inboundUrl: url };
};

export const removeBridge = async (id: string) => {
  const orgId = requestOrgId();

  const { bridge, keys } = await withOrg(orgId, async (tx) => {
    const found = await managedBridge(tx, id);
    const opened = await keysOf(tx, found);

    await tx.delete(chatBridges).where(eq(chatBridges.id, id));
    await systemLine(tx, found.channelId, 'unbridged', { body: found.provider });
    await recordAudit(tx, {
      action: 'chat_bridge.deleted',
      targetType: 'chat_bridge',
      targetId: id,
      targetLabel: found.name,
    });

    return { bridge: found, keys: opened };
  });

  await DRIVERS[bridge.provider].disconnect?.(keys).catch((error: unknown) => {
    log.warn({ err: error, bridgeId: id }, 'chat bridge: the app kept its webhook');
  });

  return { ok: true as const };
};

export const testBridge = async (id: string) => {
  const orgId = requestOrgId();

  const { bridge, keys } = await withOrg(orgId, async (tx) => {
    const found = await managedBridge(tx, id);

    return { bridge: found, keys: await keysOf(tx, found) };
  });

  if (bridge.direction === 'inbound')
    throw fail('BRIDGE_REFUSED', 'This bridge only brings messages in', { reason: 'inbound only' });

  await DRIVERS[bridge.provider]
    .send(keys, {
      text: 'erxes is connected: messages from this channel will show here.',
      name: 'erxes',
      avatarUrl: null,
      replyTo: null,
    })
    .catch((error: unknown) => {
      throw refused(error);
    });

  return { ok: true as const };
};

export { keysOf };
