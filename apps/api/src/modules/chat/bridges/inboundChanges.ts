import { appEventType } from '@erxes/core-contract';
import { chatBridges, chatMessages, type Db } from '@erxes/core-db';
import { CHAT_BRIDGE_PROVIDERS } from '@erxes/core-db/enums';
import { Text } from '@erxes/plugin-sdk/integrations';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { slackPlainText } from '~/modules/integrations/apps/slackText';
import { dropMessage } from '../messageWrites';
import { relayChange } from './changes';
import type { Provider } from './senders';

/** `app.discord.message_deleted` and the like: an edit or a delete in a bridged app, by app. */
export const CHANGE_OF = new Map<string, { provider: Provider; action: 'edit' | 'delete' }>(
  CHAT_BRIDGE_PROVIDERS.flatMap((provider) => [
    [appEventType(provider, 'message_edited'), { provider, action: 'edit' }],
    [appEventType(provider, 'message_deleted'), { provider, action: 'delete' }],
  ]),
);

/** What the apps' change events carry, by their names for it. */
const Change = z.object({
  messageId: Text.optional(),
  messageTs: z.string().optional(),
  chatId: Text.optional(),
  text: z.string().optional(),
});

/** The message's id as chat keeps it for the app (Telegram's is `<chat>:<message>`). */
const externalIdOf = (provider: Provider, change: z.output<typeof Change>) => {
  if (provider === 'slack') return change.messageTs;

  if (provider === 'telegram')
    return change.chatId && change.messageId ? `${change.chatId}:${change.messageId}` : undefined;

  return change.messageId;
};

/**
 * Applies an edit or a delete made in a bridged app to the message it brought in, and carries it
 * on to the channel's other apps. A message erxes never got (written before the bridge, or
 * erxes's own copy) is left be.
 */
export const applyChange = async (
  tx: Db,
  event: { entityId: string; payload: unknown },
  { provider, action }: { provider: Provider; action: 'edit' | 'delete' },
) => {
  const change = Change.safeParse(event.payload).data;
  const externalId = change && externalIdOf(provider, change);

  if (!change || !externalId) return;

  const [message] = await tx
    .select({
      id: chatMessages.id,
      bridgeId: chatMessages.bridgeId,
      externalId: chatMessages.externalId,
      threadId: chatMessages.threadId,
      replyCount: chatMessages.replyCount,
    })
    .from(chatMessages)
    .innerJoin(chatBridges, eq(chatBridges.id, chatMessages.bridgeId))
    .where(
      and(
        eq(chatBridges.subscriptionId, event.entityId),
        eq(chatMessages.source, provider),
        eq(chatMessages.externalId, externalId),
      ),
    )
    .limit(1);

  if (!message) return;

  if (action === 'delete') {
    await relayChange(tx, message, 'delete', message.bridgeId ?? undefined);
    await dropMessage(tx, message);

    return;
  }

  const raw = change.text?.trim();
  const text = raw && provider === 'slack' ? slackPlainText(raw, new Map()) : raw;

  if (!text) return;

  await tx
    .update(chatMessages)
    .set({ body: text, editedAt: new Date() })
    .where(eq(chatMessages.id, message.id));
  await relayChange(tx, message, 'edit', message.bridgeId ?? undefined);
};
