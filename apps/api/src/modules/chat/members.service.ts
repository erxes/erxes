import { caller, chatChannels, chatMembers, type Db, users } from '@erxes/core-db';
import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { wholeList } from '~/lib/keyset';
import { channelFor, joinedChannel, managedChannel, personJson } from './channelRows';
import type { ChannelRow } from './channelRows';
import type { ChatInputs } from './inputs';
import { systemLine } from './systemLines';

/** A channel keeps an owner: the last one hands it on before leaving or stepping down. */
export const assertAnotherOwner = async (client: Db, channelId: string, userId: string) => {
  const [other] = await client
    .select({ userId: chatMembers.userId })
    .from(chatMembers)
    .innerJoin(users, eq(users.id, chatMembers.userId))
    .where(
      and(
        eq(chatMembers.channelId, channelId),
        eq(chatMembers.role, 'owner'),
        ne(chatMembers.userId, userId),
        eq(users.status, 'active'),
      ),
    )
    .limit(1);

  if (!other) throw fail('INVALID_INPUT', 'Make someone else an owner first', { issues: [] });
};

type Inputs = ChatInputs<'chat'>;

const ROLE_ORDER = sql`CASE ${chatMembers.role} WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END`;

const selectMembers = (client: Db) =>
  client
    .select({
      userId: chatMembers.userId,
      role: chatMembers.role,
      joinedAt: chatMembers.joinedAt,
      person: sql<{
        id: string;
        name: string | null;
        email: string | null;
        avatarUrl: string | null;
        kind: 'member' | 'agent' | 'bot';
      }>`${personJson(users)}`,
    })
    .from(chatMembers)
    .innerJoin(users, eq(users.id, chatMembers.userId));

/** Active members and AI employees among these ids, with their role key. */
export const activePeople = (client: Db, ids: string[]) =>
  ids.length
    ? client
        .select({ id: users.id, role: users.role, kind: users.kind })
        .from(users)
        .where(
          and(
            inArray(users.id, ids),
            eq(users.status, 'active'),
            inArray(users.kind, ['member', 'agent']),
          ),
        )
    : Promise.resolve([]);

/** Puts active people in a channel (the ones already in it stay as they are); answers who joined. */
export const addPeople = async (client: Db, channelId: string, ids: string[]) => {
  const found = await activePeople(client, [...new Set(ids)]);

  if (found.length !== new Set(ids).size) throw fail('NOT_FOUND', 'Someone is not on the team');

  if (!found.length) return [];

  const added = await client
    .insert(chatMembers)
    .values(found.map((person) => ({ channelId, userId: person.id })))
    .onConflictDoNothing()
    .returning({ userId: chatMembers.userId });

  return added.map((row) => row.userId);
};

export const listMembers = async (client: Db, channelId: string) => {
  await channelFor(client, channelId);

  return {
    data: await wholeList((limit) =>
      selectMembers(client)
        .where(eq(chatMembers.channelId, channelId))
        .orderBy(ROLE_ORDER, asc(users.fullName))
        .limit(limit),
    ),
  };
};

/** Who may add people: a channel's owners and admins, or anyone in a public channel or a group. */
const assertMayAdd = (channel: ChannelRow) => {
  if (channel.archivedAt) throw fail('CHANNEL_ARCHIVED', 'The channel is archived');

  const open = channel.kind === 'channel' && channel.visibility === 'public';

  if (!channel.canManage && !(open && channel.membership))
    throw fail('NOT_ALLOWED', 'Only the channel’s owners and admins add people');

  if (channel.kind === 'direct')
    throw fail('NOT_ALLOWED', 'Start a group conversation to add people');
};

export const addMembers = async (client: Db, { id, userIds }: Inputs['addMembers']) => {
  const channel = await channelFor(client, id);

  assertMayAdd(channel);

  if (channel.allowedRoles.length) {
    const people = await activePeople(client, userIds);

    const outside = people.filter(
      (person) => person.kind === 'member' && !channel.allowedRoles.includes(person.role),
    );

    if (outside.length)
      throw fail('NOT_ALLOWED', 'The channel is limited to roles these people don’t hold');
  }

  const added = await addPeople(client, id, userIds);

  if (added.length) await systemLine(client, id, 'added', { mentions: added });

  return listMembers(client, id);
};

export const updateMember = async (client: Db, input: Inputs['updateMember']) => {
  const channel = await managedChannel(client, input.id);

  if (channel.kind !== 'channel') throw fail('NOT_ALLOWED', 'Only channels have roles');

  const owner = channel.membership?.role === 'owner' || !channel.membership;

  if (!owner) throw fail('NOT_ALLOWED', 'Only the channel’s owners change roles');

  if (input.role !== 'owner' && input.userId === caller('user').userId)
    await assertAnotherOwner(client, input.id, input.userId);

  const [row] = await client
    .update(chatMembers)
    .set({ role: input.role })
    .where(and(eq(chatMembers.channelId, input.id), eq(chatMembers.userId, input.userId)))
    .returning({ userId: chatMembers.userId });

  if (!row) throw fail('NOT_FOUND', 'They are not in the channel');

  const [member] = await selectMembers(client)
    .where(and(eq(chatMembers.channelId, input.id), eq(chatMembers.userId, input.userId)))
    .limit(1);

  if (!member) throw fail('NOT_FOUND', 'They are not in the channel');

  return member;
};

export const removeMember = async (client: Db, { id, userId }: Inputs['removeMember']) => {
  const channel = await managedChannel(client, id);

  if (channel.kind === 'direct') throw fail('NOT_ALLOWED', 'Nobody leaves a direct conversation');

  const [target] = await client
    .select({ role: chatMembers.role, kind: users.kind })
    .from(chatMembers)
    .innerJoin(users, eq(users.id, chatMembers.userId))
    .where(and(eq(chatMembers.channelId, id), eq(chatMembers.userId, userId)))
    .limit(1);

  if (channel.isDefault && target?.kind !== 'agent')
    throw fail('DEFAULT_CHANNEL', 'Everyone stays in the default channel');

  if (!target) throw fail('NOT_FOUND', 'They are not in the channel');

  const callerIsOwner = channel.membership?.role === 'owner' || !channel.membership;

  if (target.role !== 'member' && !callerIsOwner)
    throw fail('NOT_ALLOWED', 'Only the channel’s owners remove its admins and owners');

  if (target.role === 'owner') await assertAnotherOwner(client, id, userId);

  await client
    .delete(chatMembers)
    .where(and(eq(chatMembers.channelId, id), eq(chatMembers.userId, userId)));
  await systemLine(client, id, 'removed', { mentions: [userId] });

  return { ok: true as const };
};

export const updateMembership = async (
  client: Db,
  { id, ...changes }: Inputs['updateMembership'],
) => {
  await joinedChannel(client, id);
  await client
    .update(chatMembers)
    .set(changes)
    .where(and(eq(chatMembers.channelId, id), eq(chatMembers.userId, caller('user').userId)));

  return channelFor(client, id);
};

export const markRead = async (client: Db, { id, at }: Inputs['markRead']) => {
  await joinedChannel(client, id);

  const lastReadAt = at ? new Date(at) : new Date();

  await client
    .update(chatMembers)
    .set({ lastReadAt })
    .where(and(eq(chatMembers.channelId, id), eq(chatMembers.userId, caller('user').userId)));

  return { lastReadAt };
};

/** Every member of these conversations who isn't archived away, for notifications and agents. */
export const peopleIn = (client: Db, channelId: string) =>
  client
    .select({
      userId: chatMembers.userId,
      notify: chatMembers.notify,
      kind: users.kind,
      name: users.fullName,
    })
    .from(chatMembers)
    .innerJoin(users, eq(users.id, chatMembers.userId))
    .innerJoin(chatChannels, eq(chatChannels.id, chatMembers.channelId))
    .where(
      and(
        eq(chatMembers.channelId, channelId),
        eq(users.status, 'active'),
        isNull(chatChannels.archivedAt),
      ),
    );

export const isMemberIn = async (client: Db, channelId: string, userId: string) => {
  const [row] = await client
    .select({ userId: chatMembers.userId })
    .from(chatMembers)
    .innerJoin(
      users,
      and(eq(users.id, chatMembers.userId), eq(users.kind, 'member'), eq(users.status, 'active')),
    )
    .where(and(eq(chatMembers.channelId, channelId), eq(chatMembers.userId, userId)))
    .limit(1);

  return Boolean(row);
};
