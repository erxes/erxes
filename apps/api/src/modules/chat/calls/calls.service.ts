import {
  caller,
  chatCallPeople,
  chatCalls,
  type Db,
  newId,
  requestOrgId,
  withOrg,
} from '@erxes/core-db';
import { and, eq, isNull } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { logger } from '~/logger';
import { enqueueJob } from '~/modules/jobs/jobs';
import { joinedChannel } from '../channelRows';
import type { ChatInputs } from '../inputs';
import { peopleIn } from '../members.service';
import { CHAT_CALL_QUEUE } from '../names';
import {
  type Call,
  callById,
  liveCallIn,
  liveCalls,
  lockLiveCall,
  movePeople,
  RING_MS,
  settleCall,
} from './callRows';
import { callsEnabled, closeRoom, openRoom, roomKey } from './realtime';

const log = logger.child({ component: 'chat.calls' });

type Inputs = ChatInputs<'chatCalls'>;

const ended = () => fail('CALL_ENDED', 'The call is over');

const me = () => caller('user').userId;

const assertEnabled = () => {
  if (!callsEnabled()) throw fail('CALLS_OFF', 'Calls are not set up on this server');
};

export const listCalls = async (client: Db) => ({
  enabled: callsEnabled(),
  data: callsEnabled() ? await liveCalls(client) : [],
});

/** The members a call in this conversation rings, the caller left out. */
const callable = async (client: Db, channelId: string) => {
  const channel = await joinedChannel(client, channelId);

  if (channel.archivedAt) throw fail('CHANNEL_ARCHIVED', 'The conversation is archived');

  if (channel.kind === 'channel')
    throw fail('NOT_ALLOWED', 'Calls are for direct and group conversations');

  const others = (await peopleIn(client, channelId))
    .filter((person) => person.kind === 'member' && person.userId !== me())
    .map((person) => person.userId);

  if (!others.length) throw fail('NOT_ALLOWED', 'There is nobody to call in this conversation');

  return others;
};

/** Puts the caller in a call that is on; the second one in answers it. */
const enter = async (client: Db, id: string) => {
  const call = await lockLiveCall(client, id);

  if (!call) throw ended();

  await joinedChannel(client, call.channelId);

  const here = { state: 'joined' as const, seenAt: new Date() };

  await client
    .insert(chatCallPeople)
    .values({ callId: id, userId: me(), ...here })
    .onConflictDoUpdate({ target: [chatCallPeople.callId, chatCallPeople.userId], set: here });

  if (call.startedBy !== me())
    await client
      .update(chatCalls)
      .set({ answeredAt: new Date() })
      .where(and(eq(chatCalls.id, id), isNull(chatCalls.answeredAt)));

  return callById(client, id);
};

/** The key first, then the caller's place, so nobody counts as in a call they can't hear. */
const joinWith = async (call: Pick<Call, 'id' | 'meetingId' | 'kind'>) => {
  const key = await roomKey(call.meetingId, call.kind, me());

  return { call: await withOrg(requestOrgId(), (tx) => enter(tx, call.id)), ...key };
};

/** Saves the call and starts it ringing; null when someone else started one here meanwhile. */
const ring = async (
  client: Db,
  { channelId, kind, meetingId }: Inputs['start'] & { meetingId: string },
) => {
  const others = await callable(client, channelId);

  const [call] = await client
    .insert(chatCalls)
    .values({ id: newId(), channelId, kind, meetingId, startedBy: me() })
    .onConflictDoNothing()
    .returning();

  if (!call) return null;

  await client
    .insert(chatCallPeople)
    .values([
      { callId: call.id, userId: me(), state: 'joined', seenAt: new Date() },
      ...others.map((userId) => ({ callId: call.id, userId })),
    ]);
  await enqueueJob(client, {
    orgId: requestOrgId(),
    queue: CHAT_CALL_QUEUE,
    payload: { callId: call.id, round: 1 },
    runAt: new Date(call.createdAt.getTime() + RING_MS),
    dedupeKey: `${CHAT_CALL_QUEUE}:${call.id}:1`,
  });

  return callById(client, call.id);
};

export const startCall = async (input: Inputs['start']) => {
  assertEnabled();

  const orgId = requestOrgId();

  const live = await withOrg(orgId, async (tx) => {
    await callable(tx, input.channelId);

    return liveCallIn(tx, input.channelId);
  });

  if (live) return joinWith(live);

  const meetingId = await openRoom();
  const key = await roomKey(meetingId, input.kind, me());
  const call = await withOrg(orgId, (tx) => ring(tx, { ...input, meetingId }));

  if (call) return { call, ...key };

  await closeRoom(meetingId);

  const other = await withOrg(orgId, (tx) => liveCallIn(tx, input.channelId));

  if (!other) throw ended();

  return joinWith(other);
};

export const joinCall = async (id: string) => {
  assertEnabled();

  const call = await withOrg(requestOrgId(), async (tx) => {
    const found = await callById(tx, id);

    await joinedChannel(tx, found.channelId);

    return found;
  });

  if (call.endedAt) throw ended();

  return joinWith(call);
};

const mine = () => eq(chatCallPeople.userId, me());

/** The caller stops the ringing, or walks out; a call already over needs neither. */
const stepOut = async (client: Db, id: string, from: 'ringing' | 'joined') => {
  const call = await lockLiveCall(client, id);
  const to = from === 'ringing' ? 'declined' : 'left';

  if (call && (await movePeople(client, id, from, to, mine()))) await settleCall(client, call);

  return { ok: true as const };
};

export const declineCall = (client: Db, id: string) => stepOut(client, id, 'ringing');

export const leaveCall = (client: Db, id: string) => stepOut(client, id, 'joined');

/** The caller is still in the call, and how their sound travels goes to the log. */
export const seenInCall = async (client: Db, { id, delayMs, lostPercent }: Inputs['seen']) => {
  const seen = await client
    .update(chatCallPeople)
    .set({ seenAt: new Date() })
    .where(and(eq(chatCallPeople.callId, id), mine(), eq(chatCallPeople.state, 'joined')))
    .returning({ callId: chatCallPeople.callId });

  if (!seen.length) throw ended();

  if (delayMs !== undefined)
    log.info({ callId: id, userId: me(), delayMs, lostPercent }, 'chat: call quality');

  return { ok: true as const };
};
