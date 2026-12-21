import {
  type ChatArtifact,
  chatBridgePosts,
  chatBridges,
  chatMessages,
  type Db,
  files,
  users,
  withOrg,
} from '@erxes/core-db';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { appLink } from '~/modules/email/email';
import { readFileBytes } from '~/modules/files/files.service';
import { defineJob } from '~/modules/jobs/jobs';
import { inOrder } from '~/lib/sequence';
import { CHAT_BRIDGE_QUEUE, chatLink } from '../names';
import { bridgeKeys } from './bridges.service';
import { DRIVERS, type Outgoing, type OutgoingFile, type Provider, refusalOf } from './senders';

const Payload = z.object({ messageId: z.string(), bridgeId: z.string() });

const root = alias(chatMessages, 'chat_root');

const SOURCE_NAMES = {
  slack: 'Slack',
  discord: 'Discord',
  telegram: 'Telegram',
  webhook: 'webhook',
};

/** The most files one message carries to an app. */
const MAX_FILES = 10;

/** Only public https pictures reach other apps; an erxes file link would ask them to sign in. */
const publicPicture = (url: string | null | undefined) =>
  url?.startsWith('https://') ? url : null;

type Attached = Pick<typeof files.$inferSelect, 'id' | 'name' | 'contentType' | 'size'>;

const outgoingOf = (
  row: {
    body: string;
    source: keyof typeof SOURCE_NAMES | 'erxes';
    author: { name: string; avatarUrl?: string } | null;
    name: string | null;
    email: string | null;
    avatarUrl: string | null;
    replyTo: string | null;
  },
  attached: Attached[],
): Omit<Outgoing, 'files' | 'notedFiles' | 'threadExternalId' | 'links'> => {
  const via = row.source === 'erxes' ? '' : ` (${SOURCE_NAMES[row.source]})`;

  // A message of files alone says their names, which the files themselves show.
  const namesOnly =
    attached.length > 0 && row.body === attached.map((file) => file.name).join(', ');

  return {
    text: namesOnly ? '' : row.body,
    name: `${row.author?.name ?? row.name ?? row.email ?? 'erxes'}${via}`,
    avatarUrl: publicPicture(row.author?.avatarUrl ?? row.avatarUrl),
    replyTo: row.replyTo,
  };
};

const ATTACHED_TYPES: Partial<Record<ChatArtifact['format'], string>> = {
  csv: 'text/csv',
  markdown: 'text/markdown',
};

const artifactsFor = async (
  tx: Db,
  provider: Provider,
  row: { channelId: string; threadId: string | null; artifacts: ChatArtifact[] },
  messageId: string,
) => {
  const max = DRIVERS[provider].fileMaxBytes ?? 0;
  const attachments: OutgoingFile[] = [];
  const named: ChatArtifact[] = [];

  for (const artifact of row.artifacts) {
    const body = Buffer.from(artifact.content, 'utf8');
    const contentType = ATTACHED_TYPES[artifact.format];

    if (contentType && body.length <= max)
      attachments.push({ name: artifact.filename, contentType, body });
    else named.push(artifact);
  }

  const url = named.length
    ? await appLink(tx, chatLink(row.channelId, row.threadId ?? messageId))
    : '';

  return { attachments, links: named.map((artifact) => ({ title: artifact.title, url })) };
};

const threadExternalIdOf = async (
  tx: Db,
  bridgeId: string,
  row: { rootId: string | null; rootBridgeId: string | null; rootExternalId: string | null },
) => {
  if (!row.rootId) return null;

  const [post] = await tx
    .select({ externalId: chatBridgePosts.externalId })
    .from(chatBridgePosts)
    .where(and(eq(chatBridgePosts.bridgeId, bridgeId), eq(chatBridgePosts.messageId, row.rootId)))
    .limit(1);

  return post?.externalId ?? (row.rootBridgeId === bridgeId ? row.rootExternalId : null);
};

/** The message as it goes out over the bridge, with the bridge's keys; null when it can't. */
export const loadOutgoing = (orgId: string, { messageId, bridgeId }: z.infer<typeof Payload>) =>
  withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({
        bridge: chatBridges,
        channelId: chatMessages.channelId,
        threadId: chatMessages.threadId,
        body: chatMessages.body,
        fileIds: chatMessages.fileIds,
        artifacts: chatMessages.artifacts,
        source: chatMessages.source,
        author: chatMessages.author,
        name: users.fullName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        replyTo: root.body,
        rootId: root.id,
        rootBridgeId: root.bridgeId,
        rootExternalId: root.externalId,
      })
      .from(chatMessages)
      .innerJoin(chatBridges, eq(chatBridges.channelId, chatMessages.channelId))
      .leftJoin(users, eq(users.id, chatMessages.userId))
      .leftJoin(root, eq(root.id, chatMessages.threadId))
      .where(
        and(
          eq(chatMessages.id, messageId),
          eq(chatBridges.id, bridgeId),
          ne(chatBridges.status, 'paused'),
        ),
      )
      .limit(1);

    if (!row || (!row.body && !row.fileIds.length && !row.artifacts.length)) return null;

    const attached = row.fileIds.length
      ? await tx
          .select({
            id: files.id,
            name: files.name,
            contentType: files.contentType,
            size: files.size,
          })
          .from(files)
          .where(and(inArray(files.id, row.fileIds), eq(files.status, 'ready')))
      : [];

    const made = await artifactsFor(tx, row.bridge.provider, row, messageId);

    return {
      provider: row.bridge.provider,
      bridged: {
        keys: (await bridgeKeys(tx, row.bridge)).keys,
        externalChannelId: row.bridge.externalChannelId,
      },
      attached,
      made: made.attachments,
      outgoing: {
        ...outgoingOf(row, attached),
        threadExternalId: await threadExternalIdOf(tx, bridgeId, row),
        links: made.links,
      },
    };
  });

/**
 * The files' bytes where the app takes them, up to its size (read outside any scope); the
 * others go as their names, to open in erxes.
 */
const filesFor = async (orgId: string, provider: Provider, attached: Attached[]) => {
  const max = DRIVERS[provider].fileMaxBytes ?? 0;
  const sent = attached.filter((file) => file.size <= max).slice(0, MAX_FILES);
  const sentIds = new Set(sent.map((file) => file.id));

  const read: OutgoingFile[] = [];

  // One file in memory at a time while it's read: each is up to the app's limit.
  await inOrder(sent, async (file) => {
    const { body } = await readFileBytes(orgId, file.id);

    read.push({ name: file.name, contentType: file.contentType, body });
  });

  return {
    files: read,
    notedFiles: attached.filter((file) => !sentIds.has(file.id)).map((file) => file.name),
  };
};

/** The bridge failing with what the app said, or working again. */
export const settle = (orgId: string, bridgeId: string, lastError: string | null) =>
  withOrg(orgId, (tx) =>
    tx
      .update(chatBridges)
      .set(
        lastError
          ? { status: 'failing', lastError }
          : { status: 'active', lastError: null, lastDeliveredAt: new Date() },
      )
      .where(and(eq(chatBridges.id, bridgeId), ne(chatBridges.status, 'paused'))),
  );

/** Keeps the copy's id in the app, while the message is still there (it may go meanwhile). */
const remember = (orgId: string, messageId: string, bridgeId: string, externalId: string) =>
  withOrg(orgId, (tx) =>
    tx
      .insert(chatBridgePosts)
      .select(
        tx
          .select({
            orgId: chatMessages.orgId,
            bridgeId: sql<string>`${bridgeId}`.as('bridge_id'),
            messageId: chatMessages.id,
            externalId: sql<string>`${externalId}`.as('external_id'),
            createdAt: sql<Date>`now()`.as('created_at'),
          })
          .from(chatMessages)
          .where(eq(chatMessages.id, messageId)),
      )
      .onConflictDoNothing(),
  );

/**
 * Sends one message over one bridge, through its connection, with its files where the app takes
 * them; the app's refusal (or a connection that is off or gone) marks the bridge failing, then
 * retries.
 */
export const chatBridgeJob = defineJob({
  queue: CHAT_BRIDGE_QUEUE,
  payload: Payload,
  retry: { attempts: 6, delay: 15, maxDelay: 1800 },
  async handle({ orgId, payload }) {
    const found = await loadOutgoing(orgId, payload).catch(async (error: unknown) => {
      // The connection is off or gone: say so on the bridge.
      await settle(
        orgId,
        payload.bridgeId,
        error instanceof Error ? error.message : 'the connection could not be opened',
      );

      throw error;
    });

    if (!found) return;

    const read = await filesFor(orgId, found.provider, found.attached);

    const outgoing: Outgoing = {
      ...found.outgoing,
      files: [...read.files, ...found.made].slice(0, MAX_FILES),
      notedFiles: read.notedFiles,
    };

    const externalId = await DRIVERS[found.provider]
      .send(found.bridged, outgoing)
      .catch(async (error: unknown) => {
        const refused = refusalOf(error);

        if (refused) await settle(orgId, payload.bridgeId, refused);

        throw error;
      });

    if (externalId) await remember(orgId, payload.messageId, payload.bridgeId, externalId);

    await settle(orgId, payload.bridgeId, null);
  },
});
