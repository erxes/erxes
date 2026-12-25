import type { CHAT_SHARED_KINDS } from '@erxes/core-db/enums';
import { chatMessages, type ChatVoice, type Db, files } from '@erxes/core-db';
import { and, count, eq, isNull, sql } from 'drizzle-orm';
import { keysetPage } from '~/lib/keyset';
import { channelFor } from './channelRows';
import type { ChatInputs } from './inputs';
import { stillShown } from './messageRows';

type Kind = (typeof CHAT_SHARED_KINDS)[number];

type FileKind = Exclude<Kind, 'links'>;

/** The messages of a conversation the caller still sees. */
const shownIn = (channelId: string) =>
  and(
    eq(chatMessages.channelId, channelId),
    eq(chatMessages.kind, 'message'),
    isNull(chatMessages.deletedAt),
    stillShown(),
  );

/** Which of the messages' files a list has; a voice message's sound is only under `voice`. */
const isKind = {
  voice: sql`${chatMessages.voice} IS NOT NULL`,
  media: sql`${chatMessages.voice} IS NULL AND ${files.contentType} ~ '^(image|video)/'`,
  files: sql`${chatMessages.voice} IS NULL AND ${files.contentType} !~ '^(image|video)/'`,
} satisfies Record<FileKind, unknown>;

/** One row per file of the messages, by its place among its message's files. */
const sharedFiles = (client: Db, channelId: string, kind: FileKind) =>
  client
    .select({
      id: sql<string>`${chatMessages.id} || ':' || shared_file.place`.as('id'),
      messageId: sql<string>`${chatMessages.id}`.as('message_id'),
      userId: chatMessages.userId,
      fileId: sql<string | null>`${files.id}`.as('file_id'),
      name: files.name,
      contentType: sql<string | null>`${files.contentType}`.as('content_type'),
      size: sql<number | null>`${files.size}::float`.as('size'),
      voice: sql<ChatVoice | null>`${chatMessages.voice}`.as('voice'),
      createdAt: chatMessages.createdAt,
    })
    .from(chatMessages)
    .innerJoinLateral(
      sql`unnest(${chatMessages.fileIds}) WITH ORDINALITY AS shared_file(file_id, place)`,
      sql`true`,
    )
    .innerJoin(files, and(eq(files.id, sql`shared_file.file_id`), eq(files.status, 'ready')))
    .where(and(shownIn(channelId), isKind[kind]))
    .as('shared');

/** One row per link written in the messages. */
const sharedLinks = (client: Db, channelId: string) =>
  client
    .select({
      id: sql<string>`${chatMessages.id} || ':' || shared_link.place`.as('id'),
      messageId: sql<string>`${chatMessages.id}`.as('message_id'),
      userId: chatMessages.userId,
      fileId: sql<string | null>`null::text`.as('file_id'),
      name: sql<string>`shared_link.found[1]`.as('name'),
      contentType: sql<string | null>`null::text`.as('content_type'),
      size: sql<number | null>`null::float`.as('size'),
      voice: sql<ChatVoice | null>`null::jsonb`.as('voice'),
      createdAt: chatMessages.createdAt,
    })
    .from(chatMessages)
    .innerJoinLateral(
      sql`regexp_matches(${chatMessages.body}, 'https?://[^\\s<>"()\\[\\]]+', 'g') WITH ORDINALITY AS shared_link(found, place)`,
      sql`true`,
    )
    .where(shownIn(channelId))
    .as('shared');

const sharedOf = (client: Db, channelId: string, kind: Kind) =>
  kind === 'links' ? sharedLinks(client, channelId) : sharedFiles(client, channelId, kind);

export const listShared = async (
  client: Db,
  { channelId, kind, ...query }: ChatInputs<'chatMessages'>['shared'],
) => {
  await channelFor(client, channelId);

  const items = sharedOf(client, channelId, kind);

  return keysetPage(
    client,
    { table: items, id: items.id, createdAt: items.createdAt },
    undefined,
    query,
    (where, orderBy, limit) =>
      client
        .select()
        .from(items)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );
};

const countOf = async (client: Db, channelId: string, kind: Kind) => {
  const [row] = await client.select({ total: count() }).from(sharedOf(client, channelId, kind));

  return row?.total ?? 0;
};

export const countShared = async (client: Db, channelId: string) => {
  await channelFor(client, channelId);

  return {
    media: await countOf(client, channelId, 'media'),
    files: await countOf(client, channelId, 'files'),
    voice: await countOf(client, channelId, 'voice'),
    links: await countOf(client, channelId, 'links'),
  };
};
