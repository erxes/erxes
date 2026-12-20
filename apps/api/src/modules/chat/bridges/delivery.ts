import { chatBridges, chatMessages, users, withOrg } from '@erxes/core-db';
import { and, eq, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { defineJob } from '~/modules/jobs/jobs';
import { CHAT_BRIDGE_QUEUE } from '../names';
import { bridgeKeys } from './bridges.service';
import { DRIVERS, type Outgoing, refusalOf } from './senders';

const Payload = z.object({ messageId: z.string(), bridgeId: z.string() });

const root = alias(chatMessages, 'chat_root');

const SOURCE_NAMES = {
  slack: 'Slack',
  discord: 'Discord',
  telegram: 'Telegram',
  webhook: 'webhook',
};

/** Only public https pictures reach other apps; an erxes file link would ask them to sign in. */
const publicPicture = (url: string | null | undefined) =>
  url?.startsWith('https://') ? url : null;

const outgoingOf = (row: {
  body: string;
  fileCount: number;
  source: keyof typeof SOURCE_NAMES | 'erxes';
  author: { name: string; avatarUrl?: string } | null;
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
  replyTo: string | null;
}): Outgoing => {
  const files = row.fileCount
    ? `\n(${row.fileCount} attachment${row.fileCount > 1 ? 's' : ''} in erxes)`
    : '';

  const via = row.source === 'erxes' ? '' : ` (${SOURCE_NAMES[row.source]})`;

  return {
    text: `${row.body}${files}`,
    name: `${row.author?.name ?? row.name ?? row.email ?? 'erxes'}${via}`,
    avatarUrl: publicPicture(row.author?.avatarUrl ?? row.avatarUrl),
    replyTo: row.replyTo,
  };
};

const load = (orgId: string, { messageId, bridgeId }: z.infer<typeof Payload>) =>
  withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({
        bridge: chatBridges,
        body: chatMessages.body,
        fileIds: chatMessages.fileIds,
        source: chatMessages.source,
        author: chatMessages.author,
        name: users.fullName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        replyTo: root.body,
      })
      .from(chatMessages)
      .innerJoin(chatBridges, eq(chatBridges.channelId, chatMessages.channelId))
      .leftJoin(users, eq(users.id, chatMessages.userId))
      .leftJoin(root, eq(root.id, chatMessages.threadId))
      .where(
        and(
          eq(chatMessages.id, messageId),
          eq(chatBridges.id, bridgeId),
          ne(chatBridges.status, 'paused'),
        ),
      )
      .limit(1);

    if (!row || !row.body) return null;

    return {
      provider: row.bridge.provider,
      bridged: {
        keys: (await bridgeKeys(tx, row.bridge)).keys,
        externalChannelId: row.bridge.externalChannelId,
      },
      outgoing: outgoingOf({ ...row, fileCount: row.fileIds.length }),
    };
  });

const settle = (orgId: string, bridgeId: string, lastError: string | null) =>
  withOrg(orgId, (tx) =>
    tx
      .update(chatBridges)
      .set(
        lastError
          ? { status: 'failing', lastError }
          : { status: 'active', lastError: null, lastDeliveredAt: new Date() },
      )
      .where(and(eq(chatBridges.id, bridgeId), ne(chatBridges.status, 'paused'))),
  );

/**
 * Sends one message over one bridge, through its connection; the app's refusal (or a connection
 * that is off or gone) marks the bridge failing, then retries.
 */
export const chatBridgeJob = defineJob({
  queue: CHAT_BRIDGE_QUEUE,
  payload: Payload,
  retry: { attempts: 6, delay: 15, maxDelay: 1800 },
  async handle({ orgId, payload }) {
    const found = await load(orgId, payload).catch(async (error: unknown) => {
      // The connection is off or gone: say so on the bridge.
      await settle(
        orgId,
        payload.bridgeId,
        error instanceof Error ? error.message : 'the connection could not be opened',
      );

      throw error;
    });

    if (!found) return;

    try {
      await DRIVERS[found.provider].send(found.bridged, found.outgoing);
    } catch (error) {
      const refused = refusalOf(error);

      if (refused) await settle(orgId, payload.bridgeId, refused);

      throw error;
    }

    await settle(orgId, payload.bridgeId, null);
  },
});
