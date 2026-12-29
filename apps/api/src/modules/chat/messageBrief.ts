import type { ChatLastMessage, ChatQuote } from '@erxes/core-contract';
import type { chatMembers } from '@erxes/core-db';
import { chatChannels, chatMessages, files, users } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core';

const quoted = alias(chatMessages, 'chat_quoted');
const newest = alias(chatMessages, 'chat_newest');
const briefWriter = alias(users, 'chat_brief_writer');

type Brief = Record<'id' | 'userId' | 'body' | 'fileIds' | 'voice' | 'author', AnyPgColumn>;

/** A message in brief, its fields for `json_build_object`: who wrote it, its start, what it carries. */
const briefFields = (message: Brief) => sql`'id', ${message.id}, 'userId', ${message.userId},
  'name', coalesce(
    (SELECT coalesce(${briefWriter.fullName}, ${briefWriter.email}) FROM ${users} ${briefWriter} WHERE ${briefWriter.id} = ${message.userId}),
    ${message.author} ->> 'name'),
  'body', left(trim(regexp_replace(regexp_replace(${message.body}, '<a2ui>.*?(</a2ui>|$)', '', 'g'), '\\s+', ' ', 'g')), 200),
  'contentType', (SELECT ${files.contentType} FROM ${files} WHERE ${files.id} = ${message.fileIds}[1]),
  'voiceSeconds', (${message.voice} ->> 'seconds')::float`;

/** The message another one answers, for its quote. */
export const quoteOf = () =>
  sql<ChatQuote | null>`CASE WHEN ${chatMessages.replyToId} IS NULL THEN NULL ELSE (
    SELECT json_build_object(${briefFields(quoted)}, 'deleted', ${quoted.deletedAt} IS NOT NULL)
    FROM ${chatMessages} ${quoted} WHERE ${quoted.id} = ${chatMessages.replyToId}
  ) END`;

type Reader = Pick<typeof chatMembers, 'clearedAt'>;

/** The conversation's newest message its reader still sees. */
export const lastMessageFor = (reader: { [K in keyof Reader]: AnyPgColumn }) =>
  sql<ChatLastMessage | null>`(
    SELECT json_build_object(${briefFields(newest)}) FROM ${chatMessages} ${newest}
    WHERE ${newest.channelId} = ${chatChannels.id} AND ${newest.orgId} = ${chatChannels.orgId}
      AND ${newest.threadId} IS NULL AND ${newest.kind} = 'message' AND ${newest.deletedAt} IS NULL
      AND (${reader.clearedAt} IS NULL OR ${newest.createdAt} > ${reader.clearedAt})
    ORDER BY ${newest.createdAt} DESC NULLS LAST, ${newest.id} DESC NULLS LAST LIMIT 1)`;
