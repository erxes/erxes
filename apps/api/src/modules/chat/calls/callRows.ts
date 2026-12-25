import type { ChatCall } from '@erxes/core-contract';
import {
  caller,
  chatCallPeople,
  chatCalls,
  chatChannels,
  type Db,
  requestOrgId,
  users,
} from '@erxes/core-db';
import { and, asc, desc, eq, exists, getTableColumns, isNull, type SQL, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { enqueueJob } from '~/modules/jobs/jobs';
import { notify } from '~/modules/notifications/notifications.service';
import { CHAT_CALL_CLOSE_QUEUE, chatLink } from '../names';
import { systemLine } from '../systemLines';
import { personJson } from '../channelRows';

/** A call rings this long; whoever hasn't answered by then missed it. */
export const RING_MS = 45_000;

/** Someone in the call who gave no sign of life for this long has left it. */
export const SILENT_MS = 75_000;

/** The most calls one member sees at once. */
const LIVE_MAX = 20;

export type Call = typeof chatCalls.$inferSelect;

type State = typeof chatCallPeople.$inferSelect.state;

const isLive = isNull(chatCalls.endedAt);

const selectCalls = (client: Db, where: SQL | undefined) =>
  client
    .select({
      ...getTableColumns(chatCalls),
      channelName: chatChannels.name,
      people: sql<ChatCall['people']>`(
        SELECT json_agg(${personJson(users)}::jsonb || jsonb_build_object('state', ${chatCallPeople.state})
          ORDER BY ${users.fullName} NULLS LAST, ${users.id})
        FROM ${chatCallPeople} JOIN ${users} ON ${users.id} = ${chatCallPeople.userId}
        WHERE ${chatCallPeople.callId} = ${chatCalls.id})`,
    })
    .from(chatCalls)
    .innerJoin(chatChannels, eq(chatChannels.id, chatCalls.channelId))
    .where(where);

/** Calls going on that ring the caller, or that they are or were in. */
export const liveCalls = (client: Db) =>
  selectCalls(
    client,
    and(
      isLive,
      exists(
        client
          .select({ one: sql`1` })
          .from(chatCallPeople)
          .where(
            and(
              eq(chatCallPeople.callId, chatCalls.id),
              eq(chatCallPeople.userId, caller('user').userId),
            ),
          ),
      ),
    ),
  )
    .orderBy(desc(chatCalls.createdAt))
    .limit(LIVE_MAX);

export const callById = async (client: Db, id: string) => {
  const [row] = await selectCalls(client, eq(chatCalls.id, id)).limit(1);

  if (!row) throw fail('NOT_FOUND', 'Call not found');

  return row;
};

/** The call going on in a conversation. */
export const liveCallIn = async (client: Db, channelId: string) => {
  const [row] = await client
    .select()
    .from(chatCalls)
    .where(and(eq(chatCalls.channelId, channelId), isLive))
    .limit(1);

  return row;
};

/** A call that is still on, locked, so two people's changes to it follow each other. */
export const lockLiveCall = async (client: Db, id: string) => {
  const [row] = await client
    .select()
    .from(chatCalls)
    .where(and(eq(chatCalls.id, id), isLive))
    .for('update')
    .limit(1);

  return row;
};

/** Moves people of a call from one state to another; answers whether anyone moved. */
export const movePeople = async (
  client: Db,
  callId: string,
  from: State,
  to: State,
  which?: SQL,
) => {
  const moved = await client
    .update(chatCallPeople)
    .set({ state: to })
    .where(and(eq(chatCallPeople.callId, callId), eq(chatCallPeople.state, from), which))
    .returning({ userId: chatCallPeople.userId });

  return moved.length > 0;
};

const peopleOf = (client: Db, callId: string) =>
  client
    .select({ userId: chatCallPeople.userId, state: chatCallPeople.state, name: users.fullName })
    .from(chatCallPeople)
    .innerJoin(users, eq(users.id, chatCallPeople.userId))
    .where(eq(chatCallPeople.callId, callId))
    .orderBy(asc(chatCallPeople.userId));

type Person = Awaited<ReturnType<typeof peopleOf>>[number];

const tellMissed = async (client: Db, call: Call, people: Person[]) => {
  const missed = people.filter((person) => person.state === 'missed').map((row) => row.userId);

  if (!missed.length) return;

  const name = people.find((person) => person.userId === call.startedBy)?.name ?? 'Someone';

  await notify(client, {
    userIds: missed,
    kind: 'core.chat.missed_call',
    title: `Missed ${call.kind} call from ${name}`,
    link: chatLink(call.channelId),
    entityType: 'chat.channel',
    entityId: call.channelId,
    dedupeKey: `chat:call:${call.id}:missed`,
    data: { caller: name, kind: call.kind },
  });
};

/** Writes the call's line in the conversation (`call voice 184` seconds, or `call voice missed`). */
const endCall = async (client: Db, call: Call) => {
  const endedAt = new Date();

  const seconds = call.answeredAt
    ? Math.max(1, Math.round((endedAt.getTime() - call.answeredAt.getTime()) / 1000))
    : null;

  await client.update(chatCalls).set({ endedAt }).where(eq(chatCalls.id, call.id));
  await movePeople(client, call.id, 'joined', 'left');
  await movePeople(client, call.id, 'ringing', 'missed');
  await systemLine(client, call.channelId, 'call', {
    body: `${call.kind} ${seconds ?? 'missed'}`,
    userId: call.startedBy,
  });
  await client
    .update(chatChannels)
    .set({ lastMessageAt: endedAt })
    .where(eq(chatChannels.id, call.channelId));
  await tellMissed(client, call, await peopleOf(client, call.id));
  await enqueueJob(client, {
    orgId: requestOrgId(),
    queue: CHAT_CALL_CLOSE_QUEUE,
    payload: { meetingId: call.meetingId },
    dedupeKey: `${CHAT_CALL_CLOSE_QUEUE}:${call.id}`,
  });
};

/**
 * Ends the call once nobody is left to talk to: fewer than two people in it and nobody it still
 * rings, or its starter gone before anyone answered. Answers whether it goes on.
 */
export const settleCall = async (client: Db, call: Call) => {
  const people = await peopleOf(client, call.id);
  const joined = people.filter((person) => person.state === 'joined');
  const rings = people.some((person) => person.state === 'ringing');
  const goesOn = joined.length > 1 || (joined.length === 1 && rings);

  if (!goesOn) await endCall(client, call);

  return goesOn;
};
