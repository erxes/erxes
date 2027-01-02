import { assistantThreads, chatChannels, type Db, newId } from '@erxes/core-db';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Asked, AskedPayload } from './askedMessage';

/**
 * The AI employee's own thread behind its direct chat with the asker: one for good, so it
 * remembers what it did, and the asker follows its steps there. Undefined in any other chat.
 */
export const directThread = async (
  tx: Db,
  { channel, agentName }: Asked,
  { agentId, askerId }: AskedPayload,
) => {
  if (channel.kind !== 'direct') return undefined;

  const [created] = await tx
    .insert(assistantThreads)
    .values({
      id: newId(),
      userId: askerId,
      actsAs: agentId,
      title: agentName,
      background: true,
      channelId: channel.id,
    })
    .onConflictDoNothing()
    .returning({ id: assistantThreads.id });

  if (created) {
    // The chat on screen reads its thread's id with the channel.
    await tx
      .update(chatChannels)
      .set({ updatedAt: sql`now()` })
      .where(eq(chatChannels.id, channel.id));

    return { id: created.id, started: true };
  }

  const [kept] = await tx
    .select({ id: assistantThreads.id })
    .from(assistantThreads)
    .where(eq(assistantThreads.channelId, channel.id))
    .limit(1);

  return kept && { id: kept.id, started: false };
};

/** The asker stopped the AI employee after they sent the message. */
export const stoppedSince = async (tx: Db, threadId: string, sentAt: Date) => {
  const stopped = await tx
    .select({ id: assistantThreads.id })
    .from(assistantThreads)
    .where(and(eq(assistantThreads.id, threadId), gt(assistantThreads.stoppedAt, sentAt)));

  return stopped.length > 0;
};
