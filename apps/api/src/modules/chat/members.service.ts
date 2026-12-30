import { caller, chatChannels, chatMembers, type Db, users } from '@erxes/core-db';
import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { wholeList } from '~/lib/keyset';
import { ownCategory } from './categories.service';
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
      lastReadAt: chatMembers.lastReadAt,
      joinedAt: chatMembers.joinedAt,
      status: users.status,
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
export const addPeople = async (
  client: Db,
  channelId: string,
  ids: string[],
  allowedRoles: string[],
) => {
  const found = await activePeople(client, [...new Set(ids)]);

  if (found.length !== new Set(ids).size) throw fail('NOT_FOUND', 'Someone is not on the team');

  if (allowedRoles.length && found.some((person) => !allowedRoles.includes(person.role)))
    throw fail('NOT_ALLOWED', 'The channel is limited to roles these people don’t hold');

  if (!found.length) return [];

  const added = await client
    .insert(chatMembers)
    .values(found.map((person) => ({ channelId, userId: person.id })))
    .onConflictDoNothing()
    .returning({ userId: chatMembers.userId });

  return added.map((row) => row.userId);
};

/** Everyone the caller can chat with: active members and AI employees, erxes support left out. */
export const listPeople = async (client: Db) => ({
  data: await wholeList((limit) =>
    client
      .select({
        id: users.id,
        name: users.fullName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        kind: users.kind,
      })
      .from(users)
      .where(
        and(
          eq(users.status, 'active'),
          eq(users.isSupport, false),
          inArray(users.kind, ['member', 'agent']),
        ),
      )
      .orderBy(asc(users.fullName), asc(users.id))
      .limit(limit),
  ),
});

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

/** A group whose people changed is no longer the one these people reach by picking each other. */
export const ownPeople = (client: Db, channelId: string) =>
  client
    .update(chatChannels)
    .set({ directKey: null })
    .where(and(eq(chatChannels.id, channelId), eq(chatChannels.kind, 'group')));

/** Who may add people:a channel's owners and admins, or anyone in a public channel or a group. */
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

  const added = await addPeople(client, id, userIds, channel.allowedRoles);

  if (added.length) {
    await ownPeople(client, id);
    await systemLine(client, id, 'added', { mentions: added });
  }

  return listMembers(client, id);
};

export const updateMember = async (client: Db, input: Inputs['updateMember']) => {
  const channel = await managedChannel(client, input.id);

  if (channel.kind === 'direct') throw fail('NOT_ALLOWED', 'A direct conversation has no roles');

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

  if (channel.isDefault) throw fail('DEFAULT_CHANNEL', 'Everyone stays in the default channel');

  if (channel.kind === 'direct') throw fail('NOT_ALLOWED', 'Nobody leaves a direct conversation');

  const [target] = await client
    .select({ role: chatMembers.role })
    .from(chatMembers)
    .where(and(eq(chatMembers.channelId, id), eq(chatMembers.userId, userId)))
    .limit(1);

  if (!target) throw fail('NOT_FOUND', 'They are not in the channel');

  const callerIsOwner = channel.membership?.role === 'owner' || !channel.membership;

  if (target.role !== 'member' && !callerIsOwner)
    throw fail('NOT_ALLOWED', 'Only the channel’s owners remove its admins and owners');

  if (target.role === 'owner') await assertAnotherOwner(client, id, userId);

  await client
    .delete(chatMembers)
    .where(and(eq(chatMembers.channelId, id), eq(chatMembers.userId, userId)));
  await ownPeople(client, id);
  await systemLine(client, id, 'removed', { mentions: [userId] });

  return { ok: true as const };
};

export const updateMembership = async (
  client: Db,
  { id, mutedUntil, ...changes }: Inputs['updateMembership'],
) => {
  await joinedChannel(client, id);

  // Filed only under one of the caller's own categories.
  if (changes.categoryId) await ownCategory(client, changes.categoryId);
  await client
    .update(chatMembers)
    .set({
      ...changes,
      mutedUntil: typeof mutedUntil === 'string' ? new Date(mutedUntil) : mutedUntil,
    })
    .where(and(eq(chatMembers.channelId, id), eq(chatMembers.userId, caller('user').userId)));

  return channelFor(client, id);
};

export const markRead = async (client: Db, { id, at }: Inputs['markRead']) => {
  await joinedChannel(client, id);

  const lastReadAt = at ? new Date(at) : new Date();

  await client
    .update(chatMembers)
    .set({ lastReadAt, markedUnread: false })
    .where(and(eq(chatMembers.channelId, id), eq(chatMembers.userId, caller('user').userId)));

  return { lastReadAt };
};

/** Hides the messages written so far from the caller only, and the conversation too with `hide`. */
export const clearChannel = async (client: Db, { id, hide }: Inputs['clear']) => {
  await joinedChannel(client, id);

  const now = sql`now()`;

  await client
    .update(chatMembers)
    .set({ clearedAt: now, lastReadAt: now, markedUnread: false, hidden: hide })
    .where(and(eq(chatMembers.channelId, id), eq(chatMembers.userId, caller('user').userId)));

  return channelFor(client, id);
};

/**
 * Every member of these conversations who isn't archived away, for notifications and agents. One
 * who silenced it for a while hears nothing until then.
 */
export const peopleIn = (client: Db, channelId: string) =>
  client
    .select({
      userId: chatMembers.userId,
      notify: sql<
        typeof chatMembers.$inferSelect.notify
      >`CASE WHEN ${chatMembers.mutedUntil} > now() THEN 'none' ELSE ${chatMembers.notify} END`,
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
