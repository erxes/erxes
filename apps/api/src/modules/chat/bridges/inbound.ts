import {
  chatBridgePosts,
  chatBridges,
  chatChannels,
  chatMessages,
  type Db,
  enterScope,
  events,
  integrationSubscriptions,
  system,
  withOrg,
} from '@erxes/core-db';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { defineJob } from '~/modules/jobs/jobs';
import { afterSend } from '../messageEffects';
import { insertMessage, type SavedMessage } from '../messageWrites';
import { CHAT_INBOUND_QUEUE } from '../names';
import { asked, sendChoices } from './bridgedAsks';
import { bridgeKeys } from './bridges.service';
import { type Incoming, incomingOf } from './incoming';
import { copyFiles } from './inboundFiles';
import type { Provider } from './senders';
import { externalThreadsOf, threadOf } from './threads';

/** What chat keeps of it: its text, and its files once copied into erxes. */
interface Received {
  text: string;
  fileIds: string[];
}

const MAX_TEXT = 8000;

const choicesFor = async (
  tx: Db,
  bridge: typeof chatBridges.$inferSelect,
  { message, inThread }: { message: SavedMessage; inThread: boolean },
  names: string[],
) => {
  if (!names.length || !bridge.asksAs || bridge.direction !== 'both') return null;

  if (!inThread) return { names, threadExternalId: null, replyTo: null };

  const threads = await externalThreadsOf(tx, message.threadId ?? message.id);

  return { names, threadExternalId: threads.get(bridge.id) ?? null, replyTo: message.body };
};

/**
 * Saves a bridged app's message in its channel and relays it to the channel's other bridges.
 * A paused or outbound-only bridge, or an archived channel, takes nothing; a message that
 * already arrived (an app's retry) is skipped. A message of files alone says their names, as
 * erxes's own do.
 */
const receiveBridged = (
  orgId: string,
  bridgeId: string,
  provider: Provider,
  incoming: Incoming,
  received: Received,
) =>
  enterScope(system('chat bridge'), orgId, () =>
    withOrg(orgId, async (tx) => {
      const [found] = await tx
        .select({ bridge: chatBridges, channel: chatChannels })
        .from(chatBridges)
        .innerJoin(chatChannels, eq(chatChannels.id, chatBridges.channelId))
        .where(
          and(
            eq(chatBridges.id, bridgeId),
            ne(chatBridges.status, 'paused'),
            ne(chatBridges.direction, 'outbound'),
            isNull(chatChannels.archivedAt),
          ),
        )
        .limit(1);

      const text = received.text.trim().slice(0, MAX_TEXT);

      if (!found || !text) return null;

      const { mentions, choices } = await asked(tx, found.channel.id, {
        text,
        mentionsBot: incoming.mentionsBot,
      });

      const threadId = await threadOf(
        tx,
        found.bridge,
        incoming.threadExternalId ?? incoming.replyToExternalId,
      );

      const message = await insertMessage(tx, {
        channelId: found.channel.id,
        threadId,
        body: text,
        mentions,
        fileIds: received.fileIds,
        bridged: {
          bridgeId,
          source: provider,
          externalId: incoming.externalId,
          author: incoming.author,
        },
      });

      await tx
        .update(chatBridges)
        .set({ lastReceivedAt: new Date() })
        .where(eq(chatBridges.id, bridgeId));

      if (!message) return null;

      if (incoming.threadExternalId && !threadId)
        await tx
          .insert(chatBridgePosts)
          .values({ bridgeId, messageId: message.id, externalId: incoming.threadExternalId });

      await afterSend(tx, found.channel, message);

      const inThread = Boolean(threadId ?? incoming.threadExternalId);

      return choicesFor(tx, found.bridge, { message, inThread }, choices);
    }),
  );

/** Whether the message already came in (an app's retry, or this job's): its files aren't copied again. */
const alreadyIn = (orgId: string, bridge: { channelId: string }, provider: Provider, id: string) =>
  withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({ id: chatMessages.id })
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.channelId, bridge.channelId),
          eq(chatMessages.source, provider),
          eq(chatMessages.externalId, id),
        ),
      )
      .limit(1);

    return Boolean(row);
  });

/** The text it says: its own, or the names of its files when it is only files. */
const textOf = (incoming: Incoming, missed: string[]) => {
  const names = incoming.files.map((file) => file.name).join(', ');
  const text = incoming.text.trim() || names;

  return missed.length ? `${text}\n📎 ${missed.join(', ')} (stayed in the app)` : text;
};

const Payload = z.object({ eventId: z.string(), bridgeId: z.string() });

/**
 * Brings one app message in over one bridge: the event the app's `message_received` trigger
 * published, read again here so the app is asked who wrote it, and its files are copied into
 * erxes, outside any transaction.
 */
export const chatInboundJob = defineJob({
  queue: CHAT_INBOUND_QUEUE,
  payload: Payload,
  retry: { attempts: 5, delay: 15, maxDelay: 900 },
  async handle({ orgId, payload }) {
    const found = await withOrg(orgId, async (tx) => {
      const [row] = await tx
        .select({
          payload: events.payload,
          bridge: chatBridges,
          botUserId: integrationSubscriptions.externalId,
        })
        .from(events)
        .innerJoin(chatBridges, eq(chatBridges.id, payload.bridgeId))
        .leftJoin(
          integrationSubscriptions,
          eq(integrationSubscriptions.id, chatBridges.subscriptionId),
        )
        .where(eq(events.id, payload.eventId))
        .limit(1);

      return row;
    });

    if (!found) return;

    const { bridge, botUserId } = found;

    const incoming = await incomingOf({ ...bridge, botUserId }, found.payload, async () =>
      withOrg(orgId, async (tx) => (await bridgeKeys(tx, bridge)).keys),
    );

    if (!incoming || (await alreadyIn(orgId, bridge, bridge.provider, incoming.externalId))) return;

    const { fileIds, missed } = await copyFiles(orgId, incoming.files);

    const choices = await receiveBridged(orgId, bridge.id, bridge.provider, incoming, {
      text: textOf(incoming, missed),
      fileIds,
    });

    if (choices) await sendChoices(orgId, bridge, choices);
  },
});
