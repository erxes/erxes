import { caller, chatMembers, type Db, requestOrgId } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { joinedChannel } from './channelRows';

/** A notification carries at most this many listeners; a bigger channel tells the organisation. */
const MAX_LISTENERS = 100;

interface Typing {
  orgId: string;
  channelId: string;
  userId: string;
  threadId?: string | null | undefined;
}

/**
 * Tells the conversation's people the caller is typing: a live signal sent on commit, never
 * stored (`k: 'typing'`, read by `modules/live/stream.http.ts`).
 */
export const signalTyping = async (client: Db, { orgId, channelId, userId, threadId }: Typing) => {
  const people = await client
    .select({ userId: chatMembers.userId })
    .from(chatMembers)
    .where(eq(chatMembers.channelId, channelId))
    .limit(MAX_LISTENERS + 1);

  const signal = {
    o: orgId,
    k: 'typing',
    c: channelId,
    w: userId,
    ...(threadId ? { h: threadId } : {}),
    ...(people.length <= MAX_LISTENERS ? { u: people.map((row) => row.userId) } : {}),
  };

  await client.execute(sql`select pg_notify('core_live', ${JSON.stringify(signal)})`);
};

export const sendTyping = async (client: Db, channelId: string, threadId?: string) => {
  await joinedChannel(client, channelId);
  await signalTyping(client, {
    orgId: requestOrgId(),
    channelId,
    userId: caller('user').userId,
    threadId,
  });

  return { ok: true as const };
};
