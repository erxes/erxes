import { caller, chatMembers, type Db, requestOrgId, withOrg } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { setTimeout as sleep } from 'node:timers/promises';
import { repeatWhile } from '~/lib/sequence';
import { logger } from '~/logger';
import { joinedChannel } from './channelRows';
import type { ChatInputs } from './inputs';

const log = logger.child({ component: 'chat' });

/** A notification carries at most this many listeners; a bigger channel tells the organisation. */
const MAX_LISTENERS = 100;

/** How often a writer is told of again; browsers show one for two of these. */
const SIGNAL_EVERY_MS = 3000;

/** Where someone is typing: the conversation itself, or a thread in it. */
interface Place {
  channelId: string;
  threadId: string | null;
}

/**
 * Tells the conversation's people who is typing: live signals sent on commit, never stored
 * (`k: 'typing'`, read by `modules/live/stream.http.ts`). They carry the database's time, so a
 * browser can tell a message that came after from one before.
 */
export const announceTyping = async (
  client: Db,
  { channelId, threadId }: Place,
  writerIds: string[],
) => {
  if (!writerIds.length) return;

  const people = await client
    .select({ userId: chatMembers.userId })
    .from(chatMembers)
    .where(eq(chatMembers.channelId, channelId))
    .limit(MAX_LISTENERS + 1);

  const signal = {
    o: requestOrgId(),
    k: 'typing',
    c: channelId,
    t: threadId,
    ...(people.length <= MAX_LISTENERS ? { u: people.map((row) => row.userId) } : {}),
  };

  await client.execute(sql`
    select pg_notify(
      'core_live',
      (${JSON.stringify(signal)}::jsonb || jsonb_build_object('w', writer, 'at', now()))::text
    )
    from unnest(${sql.param(writerIds)}::text[]) as writer
  `);
};

/** The caller is typing. */
export const sendTyping = async (client: Db, input: ChatInputs<'chat'>['typing']) => {
  await joinedChannel(client, input.id);
  await announceTyping(client, { channelId: input.id, threadId: input.threadId ?? null }, [
    caller('user').userId,
  ]);

  return { ok: true as const };
};

/**
 * Shows the writer typing until `work` ends. The last signal is out by then, so none can follow
 * the message `work` was for.
 */
export const typingDuring = async <T>(
  orgId: string,
  place: Place,
  writerId: string,
  work: () => Promise<T>,
) => {
  const tell = () =>
    withOrg(orgId, (tx) => announceTyping(tx, place, [writerId])).catch((error: unknown) => {
      log.warn({ err: error, channelId: place.channelId }, 'chat: could not show who is typing');
    });

  const done = new AbortController();

  const telling = repeatWhile(Infinity, async () => {
    await tell();
    await sleep(SIGNAL_EVERY_MS, undefined, { signal: done.signal }).catch(() => undefined);

    return !done.signal.aborted;
  });

  try {
    return await work();
  } finally {
    done.abort();
    await telling;
  }
};
