import type { AutomationSchedule, ChatPerson } from '@erxes/core-contract';
import {
  automations,
  caller,
  chatMembers,
  chatMessages,
  chatReactions,
  type Db,
  users,
} from '@erxes/core-db';
import { eq, getTableColumns, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { fail } from '~/http/errors';
import { personJson } from './channelRows';
import { quoteOf } from './messageBrief';

const writer = alias(users, 'chat_writer');
const replier = alias(users, 'chat_replier');
const replies = alias(chatMessages, 'chat_replies');

const reactionsOf = () =>
  sql<{ emoji: string; userIds: string[] }[]>`coalesce((
    SELECT json_agg(json_build_object('emoji', r.emoji, 'userIds', r.people) ORDER BY r.first)
    FROM (
      SELECT ${chatReactions.emoji} AS emoji,
        array_agg(${chatReactions.userId} ORDER BY ${chatReactions.createdAt}) AS people,
        min(${chatReactions.createdAt}) AS first
      FROM ${chatReactions} WHERE ${chatReactions.messageId} = ${chatMessages.id}
      GROUP BY ${chatReactions.emoji}) r
  ), '[]'::json)`;

const repliersOf = () =>
  sql<ChatPerson[]>`CASE WHEN ${chatMessages.replyCount} = 0 THEN '[]'::json ELSE coalesce((
    SELECT json_agg(p.person) FROM (
      SELECT ${personJson(replier)} AS person FROM ${users} ${replier}
      WHERE ${replier.id} IN (
        SELECT ${replies.userId} FROM ${chatMessages} ${replies}
        WHERE ${replies.threadId} = ${chatMessages.id} AND ${replies.userId} IS NOT NULL
        GROUP BY ${replies.userId} ORDER BY max(${replies.createdAt}) DESC LIMIT 5)) p
  ), '[]'::json) END`;

/** Written after the caller last cleared the conversation for themselves. */
export const stillShown = () =>
  sql`NOT EXISTS (SELECT 1 FROM ${chatMembers}
    WHERE ${chatMembers.channelId} = ${chatMessages.channelId}
      AND ${chatMembers.userId} = ${caller('user').userId}
      AND ${chatMembers.clearedAt} >= ${chatMessages.createdAt})`;

const automationScheduleOf = () =>
  sql<AutomationSchedule | null>`CASE
    WHEN ${automations.definition}->'trigger'->>'kind' = 'schedule'
    THEN (${automations.definition}->'trigger') - 'kind' - 'audience'
    ELSE NULL
  END`;

/** Message rows as the API answers them: the writer, reactions and the thread's people. */
export const selectMessages = (client: Db) =>
  client
    .select({
      ...getTableColumns(chatMessages),
      person: sql<ChatPerson | null>`CASE WHEN ${writer.id} IS NULL THEN NULL ELSE ${personJson(writer)} END`,
      answerId: sql<
        string | null
      >`CASE WHEN ${chatMessages.source} = 'erxes' THEN ${chatMessages.externalId} END`,
      automationSchedule: automationScheduleOf(),
      replyTo: quoteOf(),
      reactions: reactionsOf(),
      repliers: repliersOf(),
    })
    .from(chatMessages)
    .leftJoin(writer, eq(writer.id, chatMessages.userId))
    .leftJoin(automations, eq(automations.id, chatMessages.automationId));

export const messageById = async (client: Db, id: string) => {
  const [row] = await selectMessages(client).where(eq(chatMessages.id, id)).limit(1);

  if (!row) throw fail('NOT_FOUND', 'Message not found');

  return row;
};
