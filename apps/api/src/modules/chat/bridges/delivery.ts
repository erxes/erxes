import type { ChatSection } from '@erxes/core-db';
import {
  chatBridgePosts,
  chatBridges,
  chatMessages,
  files,
  organizations,
  users,
  withOrg,
} from '@erxes/core-db';
import { config } from '~/config';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { readFileBytes } from '~/modules/files/files.service';
import { stripUiBlocks } from '~/modules/assistant/ui';
import { defineJob } from '~/modules/jobs/jobs';
import { inOrder } from '~/lib/sequence';
import { CHAT_BRIDGE_QUEUE } from '../names';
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

/**
 * Where a picked part of a page opens in erxes, for the app's readers: the page, scrolled to
 * the part (they sign in to erxes first).
 */
const sectionLink = (subdomain: string, messageId: string, sectionId: string) =>
  `${config.app.url.replace('{subdomain}', subdomain)}/chat/section/${messageId}/${encodeURIComponent(sectionId)}`;

const outgoingOf = (
  row: {
    id: string;
    body: string;
    source: keyof typeof SOURCE_NAMES | 'erxes';
    author: { name: string; avatarUrl?: string } | null;
    name: string | null;
    email: string | null;
    avatarUrl: string | null;
    replyTo: string | null;
    fileIds: string[];
    sections: ChatSection[];
    subdomain: string;
  },
  attached: Attached[],
): Omit<Outgoing, 'files' | 'notedFiles'> => {
  const via = row.source === 'erxes' ? '' : ` (${SOURCE_NAMES[row.source]})`;

  // A message of files and picked parts alone says their names, which they show themselves.
  const names = [
    ...attached.filter((file) => row.fileIds.includes(file.id)).map((file) => file.name),
    ...row.sections.map((section) => section.title),
  ];

  const body = row.body.includes('<a2ui>')
    ? stripUiBlocks(row.body) || 'Shared an interactive view in erxes'
    : row.body;

  const replyTo = row.replyTo?.includes('<a2ui>')
    ? stripUiBlocks(row.replyTo) || null
    : row.replyTo;

  const namesOnly = names.length > 0 && body === names.join(', ');

  const links = row.sections.map(
    (section) => `📍 ${section.title}: ${sectionLink(row.subdomain, row.id, section.id)}`,
  );

  return {
    text: [namesOnly ? '' : body, ...links].filter(Boolean).join('\n'),
    name: `${row.author?.name ?? row.name ?? row.email ?? 'erxes'}${via}`,
    avatarUrl: publicPicture(row.author?.avatarUrl ?? row.avatarUrl),
    replyTo,
  };
};

/** The message as it goes out over the bridge, with the bridge's keys; null when it can't. */
export const loadOutgoing = (orgId: string, { messageId, bridgeId }: z.infer<typeof Payload>) =>
  withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({
        bridge: chatBridges,
        id: chatMessages.id,
        body: chatMessages.body,
        fileIds: chatMessages.fileIds,
        sections: chatMessages.sections,
        subdomain: organizations.subdomain,
        source: chatMessages.source,
        author: chatMessages.author,
        name: users.fullName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        replyTo: root.body,
      })
      .from(chatMessages)
      .innerJoin(chatBridges, eq(chatBridges.channelId, chatMessages.channelId))
      .innerJoin(organizations, eq(organizations.id, chatMessages.orgId))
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

    if (!row || (!row.body && !row.fileIds.length)) return null;

    // The picked parts' pictures go with the files.
    const fileIds = [...row.fileIds, ...row.sections.map((section) => section.snapshot)];

    const attached = fileIds.length
      ? await tx
          .select({
            id: files.id,
            name: files.name,
            contentType: files.contentType,
            size: files.size,
          })
          .from(files)
          .where(and(inArray(files.id, fileIds), eq(files.status, 'ready')))
      : [];

    return {
      provider: row.bridge.provider,
      bridged: {
        keys: (await bridgeKeys(tx, row.bridge)).keys,
        externalChannelId: row.bridge.externalChannelId,
      },
      attached,
      outgoing: outgoingOf(row, attached),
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

    const outgoing: Outgoing = {
      ...found.outgoing,
      ...(await filesFor(orgId, found.provider, found.attached)),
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
