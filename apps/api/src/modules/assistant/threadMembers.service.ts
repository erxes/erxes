import { ROOT_CONVERSATION_ID } from '@earendil-works/pi-durable';
import { AssistantSender } from '@erxes/core-contract';
import { assistantThreadMembers, assistantThreads, type Db, schema, users } from '@erxes/core-db';
import { and, desc, eq, inArray, like, sql } from 'drizzle-orm';
import { z } from 'zod';
import { oneRow } from '~/lib/rows';
import { ASSISTANT_AGENT, MEMBER_ENTRY } from './names';

type Thread = typeof assistantThreads.$inferSelect;

/** A chat with an AI employee is the team's; its work and @mention replies run in none. */
export const isShared = ({ actsAs, background }: Pick<Thread, 'actsAs' | 'background'>) =>
  actsAs !== null && !background;

const person = {
  id: users.id,
  name: sql<string>`coalesce(${users.fullName}, ${users.email}, '')`,
  email: users.email,
  avatarUrl: users.avatarUrl,
};

export const senderOf = async (client: Db, userId: string): Promise<AssistantSender> =>
  oneRow(await client.select(person).from(users).where(eq(users.id, userId)).limit(1));

export const senderPart = (sender: AssistantSender) => ({ type: 'data-sender', data: sender });

/** The line the model reads before a message: a name can't close the bracket or add a line. */
export const senderText = (data: unknown) => {
  const sender = AssistantSender.safeParse(data).data;

  return sender ? `[From: ${sender.name.replace(/[[\]\s]+/g, ' ').trim()}]` : null;
};

/** Counts a member's message in a shared chat and moves the chat up, which tells the team. */
export const noteMessage = async (client: Db, threadId: string, userId: string) => {
  await client
    .insert(assistantThreadMembers)
    .values({ threadId, userId })
    .onConflictDoUpdate({
      target: [
        assistantThreadMembers.orgId,
        assistantThreadMembers.threadId,
        assistantThreadMembers.userId,
      ],
      set: {
        messageCount: sql`${assistantThreadMembers.messageCount} + 1`,
        lastMessageAt: sql`now()`,
      },
    });

  await client
    .update(assistantThreads)
    .set({ updatedAt: sql`now()` })
    .where(eq(assistantThreads.id, threadId));
};

/**
 * The threads, each shared one with who wrote in it, the latest first: the member it belongs to
 * when nobody did (a workflow started it).
 */
export const withParticipants = async (client: Db, threads: Thread[]) => {
  const shared = threads.filter(isShared).map(({ id }) => id);

  if (!shared.length) return threads;

  const { userId, messageCount, lastMessageAt } = assistantThreadMembers;

  const latest = sql`coalesce(${lastMessageAt}, ${assistantThreads.createdAt})`;

  const people = await client
    .select({
      ...person,
      threadId: assistantThreads.id,
      messageCount: sql<number>`coalesce(${messageCount}, 0)`,
      lastMessageAt: latest.mapWith(lastMessageAt),
    })
    .from(assistantThreads)
    .leftJoin(assistantThreadMembers, eq(assistantThreadMembers.threadId, assistantThreads.id))
    .innerJoin(users, eq(users.id, sql`coalesce(${userId}, ${assistantThreads.userId})`))
    .where(inArray(assistantThreads.id, shared))
    .orderBy(desc(latest), users.id);

  return threads.map((thread) => ({
    ...thread,
    participants: people.filter(({ threadId }) => threadId === thread.id),
  }));
};

const { agentEntries } = schema;

const Sent = z
  .string()
  .transform((record): unknown => JSON.parse(record))
  .pipe(z.object({ data: z.array(z.looseObject({ type: z.string() })) }));

/**
 * Whose message a shared chat is answering: an input is committed when its run starts, so it is the
 * latest one's sender. Null before the first message, and for one without a sender (a workflow's).
 */
export const speakerOf = async (client: Db, threadId: string) => {
  const storageKey = `${ASSISTANT_AGENT}:${threadId}`;

  await client.execute(sql`select set_config('pi.storage_key', ${storageKey}, true)`);

  const [latest] = await client
    .select({ record: agentEntries.record })
    .from(agentEntries)
    .where(
      and(
        eq(agentEntries.storageKey, storageKey),
        eq(agentEntries.conversationId, ROOT_CONVERSATION_ID),
        // The record's first key. A cast to json would fail on a message with a \u0000 in it.
        like(agentEntries.record, `{"kind":"${MEMBER_ENTRY}",%`),
      ),
    )
    .orderBy(desc(agentEntries.id))
    .limit(1);

  const part = Sent.safeParse(latest?.record).data?.data.find(({ type }) => type === 'data-sender');

  return AssistantSender.safeParse(part?.['data']).data?.id ?? null;
};
