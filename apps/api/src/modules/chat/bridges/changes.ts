import { chatBridgePosts, chatBridges, type Db, requestOrgId, withOrg } from '@erxes/core-db';
import { GatewayError } from '@erxes/plugin-sdk/integrations';
import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { logger } from '~/logger';
import { defineJob } from '~/modules/jobs/jobs';
import { CHAT_CHANGE_QUEUE } from '../names';
import { bridgeKeys } from './bridges.service';
import { loadOutgoing, settle } from './delivery';
import { DRIVERS, refusalOf } from './senders';
import { externalThreadsOf } from './threads';

const log = logger.child({ component: 'chat-bridge-changes' });

const CHANGES = ['edit', 'delete'] as const;

type Change = (typeof CHANGES)[number];

const Payload = z.object({
  bridgeId: z.string(),
  messageId: z.string(),
  action: z.enum(CHANGES),
  /** The message's id in the app. */
  externalId: z.string(),
  threadExternalId: z.string().nullable(),
  /** Written in the app, not a copy erxes posted. */
  theirs: z.boolean(),
});

/**
 * Carries an edit or a delete in erxes to the apps the message went to: each copy erxes posted,
 * and, for a delete, the app it came from (where the connection may delete people's messages).
 * Call it before a deleted message's row goes: its copies are found through it.
 */
export const relayChange = async (
  tx: Db,
  message: {
    id: string;
    threadId: string | null;
    bridgeId: string | null;
    externalId: string | null;
  },
  action: Change,
  exceptBridgeId?: string,
) => {
  const copies = await tx
    .select({ bridgeId: chatBridgePosts.bridgeId, externalId: chatBridgePosts.externalId })
    .from(chatBridgePosts)
    .innerJoin(chatBridges, eq(chatBridges.id, chatBridgePosts.bridgeId))
    .where(and(eq(chatBridgePosts.messageId, message.id), ne(chatBridges.status, 'paused')));

  const changes = copies
    .filter((copy) => copy.bridgeId !== exceptBridgeId && copy.bridgeId !== message.bridgeId)
    .map((copy) => ({ ...copy, theirs: false }));

  if (action === 'delete' && message.bridgeId && message.externalId)
    if (message.bridgeId !== exceptBridgeId)
      changes.push({ bridgeId: message.bridgeId, externalId: message.externalId, theirs: true });

  if (!changes.length) return;

  const threads = await externalThreadsOf(tx, message.threadId ?? message.id);

  const threadExternalIdOf = (change: { bridgeId: string; externalId: string }) => {
    const thread = threads.get(change.bridgeId);

    return thread && thread !== change.externalId ? thread : null;
  };

  await chatChangeJob.enqueueAll(
    tx,
    changes.map((change) => ({
      orgId: requestOrgId(),
      payload: {
        ...change,
        threadExternalId: threadExternalIdOf(change),
        messageId: message.id,
        action,
      },
    })),
  );
};

/** The bridge's connection, opened; null when it is paused or gone. */
const openBridge = (orgId: string, bridgeId: string) =>
  withOrg(orgId, async (tx) => {
    const [bridge] = await tx
      .select()
      .from(chatBridges)
      .where(and(eq(chatBridges.id, bridgeId), ne(chatBridges.status, 'paused')))
      .limit(1);

    return (
      bridge && {
        provider: bridge.provider,
        bridged: {
          keys: (await bridgeKeys(tx, bridge)).keys,
          externalChannelId: bridge.externalChannelId,
        },
      }
    );
  });

/** Gone already in the app, or a message the connection may not delete: nothing to do. */
const ignorable = (error: unknown, theirs: boolean) =>
  error instanceof GatewayError && (theirs || error.status === 404);

/**
 * Edits or deletes one message in one app. A message the app no longer has, or someone's
 * message the bot may not delete, is left be; any other refusal marks the bridge failing.
 */
export const chatChangeJob = defineJob({
  queue: CHAT_CHANGE_QUEUE,
  payload: Payload,
  retry: { attempts: 5, delay: 15, maxDelay: 900 },
  async handle({ orgId, payload }) {
    const found = await openBridge(orgId, payload.bridgeId);
    const driver = found && DRIVERS[found.provider];

    if (!found || !driver) return;

    const run = async () => {
      if (payload.action === 'delete') {
        await driver.remove?.(found.bridged, payload);

        return;
      }

      const loaded = await loadOutgoing(orgId, payload);

      if (loaded)
        await driver.edit?.(found.bridged, payload.externalId, {
          ...loaded.outgoing,
          files: [],
          notedFiles: [],
        });
    };

    await run().catch(async (error: unknown) => {
      if (ignorable(error, payload.theirs)) {
        log.info({ err: error, bridgeId: payload.bridgeId }, 'chat bridge: change left be');

        return;
      }

      const refused = refusalOf(error);

      if (refused) await settle(orgId, payload.bridgeId, refused);

      throw error;
    });
  },
});
