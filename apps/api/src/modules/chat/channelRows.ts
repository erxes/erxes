import type { ChatPerson } from '@erxes/core-contract';
import { type CHAT_BRIDGE_PROVIDERS, CHAT_RUNNING_ROLES } from '@erxes/core-db/enums';
import {
  assistantThreads,
  caller,
  chatBridges,
  chatChannels,
  chatMembers,
  chatMessages,
  type Db,
  users,
} from '@erxes/core-db';
import { and, eq, getTableColumns, inArray, type SQL, sql } from 'drizzle-orm';
import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { callerCan } from '~/http/access';
import { fail } from '~/http/errors';
import { wholeList } from '~/lib/keyset';
import { lastMessageFor } from './messageBrief';

/** Members with this run every channel (announcement and role-limited ones, bridges). */
export const MANAGE_ALL = 'chat.manage';

const mine = alias(chatMembers, 'chat_mine');
const others = alias(chatMembers, 'chat_others');
const counted = alias(chatMembers, 'chat_counted');
const person = alias(users, 'chat_person');

const flag = (value: boolean) => sql.raw(value ? 'true' : 'false');

type PersonColumns = Pick<typeof users, 'id' | 'fullName' | 'email' | 'avatarUrl' | 'kind'>;

/** A person as chat shows them, as JSON built in the query (from `core_users` or an alias of it). */
export const personJson = (table: { [K in keyof PersonColumns]: AnyPgColumn }) =>
  sql`json_build_object('id', ${table.id}, 'name', ${table.fullName}, 'email', ${table.email}, 'avatarUrl', ${table.avatarUrl}, 'kind', ${table.kind})`;

/** Public channels the caller's role may find (every one with chat.manage). */
const findable = () => {
  const roleKey = caller('user').role;

  return sql`(${chatChannels.kind} = 'channel' AND ${chatChannels.visibility} = 'public' AND (${flag(callerCan(MANAGE_ALL))} OR cardinality(${chatChannels.allowedRoles}) = 0 OR ${roleKey} = ANY(${chatChannels.allowedRoles})))`;
};

/** The caller runs the channel: its owner or admin, chat.manage on a channel, anyone in a group. */
const manages = () =>
  sql<boolean>`((${flag(callerCan(MANAGE_ALL))} AND ${chatChannels.kind} = 'channel')
    OR coalesce(${inArray(mine.role, [...CHAT_RUNNING_ROLES])}, false)
    OR (${chatChannels.kind} = 'group' AND ${mine.userId} IS NOT NULL))`;

const unread = (onlyMentions: boolean) => {
  const { userId } = caller('user');

  // Mentions count in threads too; plain unread counts the conversation's own lines.
  const which = onlyMentions
    ? sql`AND ${userId} = ANY(${chatMessages.mentions})`
    : sql`AND ${chatMessages.threadId} IS NULL`;

  return sql<number>`CASE WHEN ${mine.userId} IS NULL THEN 0 ELSE (
    SELECT count(*)::int FROM ${chatMessages}
    WHERE ${chatMessages.channelId} = ${chatChannels.id}
      AND ${chatMessages.kind} = 'message' AND ${chatMessages.deletedAt} IS NULL
      AND ${chatMessages.userId} IS DISTINCT FROM ${userId}
      AND ${chatMessages.createdAt} > greatest(coalesce(${mine.lastReadAt}, ${mine.joinedAt}), ${mine.clearedAt}) ${which}
  ) END`;
};

const people = () =>
  sql<ChatPerson[]>`CASE WHEN ${chatChannels.kind} = 'channel' THEN '[]'::json ELSE coalesce((
    SELECT json_agg(p.person) FROM (
      SELECT ${personJson(person)} AS person FROM ${chatMembers} ${others}
      JOIN ${users} ${person} ON ${person.id} = ${others.userId}
      WHERE ${others.channelId} = ${chatChannels.id} AND ${others.userId} <> ${caller('user').userId}
      ORDER BY ${person.fullName} NULLS LAST LIMIT 9) p
  ), '[]'::json) END`;

const bridgeProviders = () =>
  sql<(typeof CHAT_BRIDGE_PROVIDERS)[number][]>`coalesce((
    SELECT array_agg(DISTINCT ${chatBridges.provider}) FROM ${chatBridges}
    WHERE ${chatBridges.channelId} = ${chatChannels.id} AND ${chatBridges.status} <> 'paused'
  ), '{}')`;

/** Channel rows as the API answers them, for the caller. */
const selectChannels = (client: Db) => {
  const canManage = manages();

  return client
    .select({
      ...getTableColumns(chatChannels),
      membership: {
        role: mine.role,
        notify: mine.notify,
        lastReadAt: mine.lastReadAt,
        starred: mine.starred,
        hidden: mine.hidden,
        markedUnread: mine.markedUnread,
        mutedUntil: mine.mutedUntil,
        clearedAt: mine.clearedAt,
        categoryId: mine.categoryId,
        joinedAt: mine.joinedAt,
      },
      memberCount: sql<number>`(SELECT count(*)::int FROM ${chatMembers} ${counted} WHERE ${counted.channelId} = ${chatChannels.id})`,
      unreadCount: unread(false),
      mentionCount: unread(true),
      people: people(),
      lastMessage: lastMessageFor(mine),
      bridges: bridgeProviders(),
      canManage,
      assistantThreadId: sql<string | null>`(SELECT ${assistantThreads.id} FROM ${assistantThreads}
        WHERE ${assistantThreads.channelId} = ${chatChannels.id} AND ${assistantThreads.userId} = ${caller('user').userId})`,
      canPost: sql<boolean>`(${chatChannels.archivedAt} IS NULL AND ${mine.userId} IS NOT NULL
        AND (${chatChannels.posting} = 'everyone' OR ${canManage}))`,
    })
    .from(chatChannels)
    .leftJoin(
      mine,
      and(eq(mine.channelId, chatChannels.id), eq(mine.userId, caller('user').userId)),
    );
};

export type ChannelRow = Awaited<ReturnType<typeof selectChannels>>[number];

const recentFirst = sql`coalesce(${chatChannels.lastMessageAt}, ${chatChannels.createdAt}) DESC`;

/** The caller's conversations: the ones in their list, or the ones they hid. */
export const listMyChannels = (client: Db, hidden: boolean) =>
  wholeList((limit) =>
    selectChannels(client).where(eq(mine.hidden, hidden)).orderBy(recentFirst).limit(limit),
  );

/** Public channels the caller may find, joined or not. */
export const listFindable = (client: Db, filters: SQL | undefined) =>
  wholeList((limit) =>
    selectChannels(client)
      .where(and(findable(), filters))
      .orderBy(sql`lower(${chatChannels.name})`)
      .limit(limit),
  );

/** A conversation the caller is in or may find. */
export const visibleChannel = async (client: Db, id: string) => {
  const [row] = await selectChannels(client)
    .where(and(eq(chatChannels.id, id), sql`(${mine.userId} IS NOT NULL OR ${findable()})`))
    .limit(1);

  return row;
};

export const channelFor = async (client: Db, id: string) => {
  const row = await visibleChannel(client, id);

  if (!row) throw fail('NOT_FOUND', 'Conversation not found');

  return row;
};

/** A conversation the caller is in. */
export const joinedChannel = async (client: Db, id: string) => {
  const row = await channelFor(client, id);

  if (!row.membership) throw fail('NOT_ALLOWED', 'Join the channel first');

  return row;
};

/** A conversation the caller runs; archived ones take no changes but being restored. */
export const managedChannel = async (client: Db, id: string, { archivedOk = false } = {}) => {
  const row = await channelFor(client, id);

  if (!row.canManage) throw fail('NOT_ALLOWED', 'Only the channel’s owners and admins can do this');

  if (row.archivedAt && !archivedOk) throw fail('CHANNEL_ARCHIVED', 'The channel is archived');

  return row;
};
