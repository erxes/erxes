import {
  CHAT_BRIDGE_DIRECTIONS,
  CHAT_BRIDGE_PROVIDERS,
  CHAT_BRIDGE_STATUSES,
  CHAT_CHANNEL_KINDS,
  CHAT_MEMBER_ROLES,
  CHAT_MESSAGE_KINDS,
  CHAT_MESSAGE_SOURCES,
  CHAT_NOTIFY_LEVELS,
  CHAT_POSTING,
  CHAT_VISIBILITIES,
} from '../enums';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { inList, orgIdColumn, pgTable } from '../table';
import { automations } from './automations';
import { chatCategories } from './chatCategories';
import type { ChatArtifact, ChatExternalAuthor, ChatSection, ChatVoice } from './chatValues';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';
import { integrationConnections, integrationSubscriptions } from './integrations';
import { users } from './users';

const timestamptz = () => timestamp({ withTimezone: true, mode: 'date' });

const textList = () =>
  text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`);

/**
 * A conversation of the team chat: a named channel, or a direct conversation between members
 * (and AI employees). `directKey` is a direct conversation's sorted member ids, so the same people
 * always land in the same conversation; so do a group's, until its people change. A group made
 * with a name has none.
 */
export const chatChannels = pgTable(
  'chat_channels',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    kind: text({ enum: CHAT_CHANNEL_KINDS }).notNull(),
    name: text(),
    topic: text(),
    description: text(),
    visibility: text({ enum: CHAT_VISIBILITIES }).default('public').notNull(),
    posting: text({ enum: CHAT_POSTING }).default('everyone').notNull(),
    /** Roles (keys) that find and join a public channel; empty: every member. */
    allowedRoles: textList(),
    /** The organisation's default channel: every member is in it and nobody leaves it. */
    isDefault: boolean().default(false).notNull(),
    directKey: text(),
    /** A group's or channel's picture, an uploaded file. */
    photoFileId: text(),
    createdBy: text(),
    archivedAt: timestamptz(),
    lastMessageAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_chat_channels_org_name_key')
      .on(table.orgId, sql`lower(${table.name})`)
      .where(sql`${table.kind} = 'channel'`),
    uniqueIndex('core_chat_channels_org_direct_key')
      .on(table.orgId, table.directKey)
      .where(sql`${table.directKey} is not null`),
    uniqueIndex('core_chat_channels_org_default_key')
      .on(table.orgId)
      .where(sql`${table.isDefault}`),
    index('core_chat_channels_org_kind_idx').on(table.orgId, table.kind, table.lastMessageAt),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_chat_channels_org_id_fkey',
    }).onDelete('cascade'),
    check('core_chat_channels_kind_check', inList(table.kind, CHAT_CHANNEL_KINDS)),
    check('core_chat_channels_visibility_check', inList(table.visibility, CHAT_VISIBILITIES)),
    check('core_chat_channels_posting_check', inList(table.posting, CHAT_POSTING)),
    check(
      'core_chat_channels_shape_check',
      sql`(${table.kind} = 'channel' AND ${table.name} IS NOT NULL AND ${table.directKey} IS NULL)
        OR (${table.kind} <> 'channel' AND ${table.visibility} = 'private' AND NOT ${table.isDefault}
          AND (${table.kind} = 'group' OR ${table.directKey} IS NOT NULL))`,
    ),
  ],
);

/** Who is in a conversation, and how far each has read. */
export const chatMembers = pgTable(
  'chat_members',
  {
    orgId: orgIdColumn(),
    channelId: text().notNull(),
    userId: text().notNull(),
    role: text({ enum: CHAT_MEMBER_ROLES }).default('member').notNull(),
    notify: text({ enum: CHAT_NOTIFY_LEVELS }).default('all').notNull(),
    lastReadAt: timestamptz(),
    starred: boolean().default(false).notNull(),
    /** Put away from the list; a new message brings it back. */
    hidden: boolean().default(false).notNull(),
    /** Marked unread by hand; reading it, or writing in it, clears the mark. */
    markedUnread: boolean().default(false).notNull(),
    /** Silent until then, whatever `notify` says. */
    mutedUntil: timestamptz(),
    /** The member cleared it for themselves: messages up to then no longer show to them. */
    clearedAt: timestamptz(),
    /** One of the member's own categories it is filed under. */
    categoryId: text(),
    joinedAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.channelId, table.userId], name: 'core_chat_members_pkey' }),
    index('core_chat_members_user_idx').on(table.orgId, table.userId),
    foreignKey({
      columns: [table.categoryId],
      foreignColumns: [chatCategories.id],
      name: 'core_chat_members_category_id_fkey',
    }).onDelete('set null'),
    foreignKey({
      columns: [table.channelId],
      foreignColumns: [chatChannels.id],
      name: 'core_chat_members_channel_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'core_chat_members_user_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_chat_members_org_id_fkey',
    }).onDelete('cascade'),
    check('core_chat_members_role_check', inList(table.role, CHAT_MEMBER_ROLES)),
    check('core_chat_members_notify_check', inList(table.notify, CHAT_NOTIFY_LEVELS)),
  ],
);

/**
 * A message. A reply in a thread names its first message in `threadId`; an answer to a message in
 * the conversation itself quotes it in `replyToId`. A message from a bridged app has no `userId`:
 * `author` says who wrote it and `externalId` keeps it from arriving twice.
 */
export const chatMessages = pgTable(
  'chat_messages',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    channelId: text().notNull(),
    threadId: text(),
    replyToId: text(),
    userId: text(),
    kind: text({ enum: CHAT_MESSAGE_KINDS }).default('message').notNull(),
    source: text({ enum: CHAT_MESSAGE_SOURCES }).default('erxes').notNull(),
    author: jsonb().$type<ChatExternalAuthor>(),
    bridgeId: text(),
    externalId: text(),
    /** The AI workflow that posted this message, and its name at the time. */
    automationId: text(),
    automationName: text(),
    body: text().notNull(),
    mentions: textList(),
    fileIds: textList(),
    artifacts: jsonb().$type<ChatArtifact[]>().default([]).notNull(),
    sections: jsonb().$type<ChatSection[]>().default([]).notNull(),
    /** Set on a voice message, whose sound is its first file. */
    voice: jsonb().$type<ChatVoice>(),
    replyCount: integer().default(0).notNull(),
    lastReplyAt: timestamptz(),
    pinnedAt: timestamptz(),
    pinnedBy: text(),
    editedAt: timestamptz(),
    deletedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [
    index('core_chat_messages_channel_idx')
      .on(table.orgId, table.channelId, table.createdAt.desc(), table.id.desc())
      .where(sql`${table.threadId} is null`),
    index('core_chat_messages_thread_idx').on(
      table.orgId,
      table.threadId,
      table.createdAt,
      table.id,
    ),
    index('core_chat_messages_reply_to_idx')
      .on(table.orgId, table.replyToId)
      .where(sql`${table.replyToId} is not null`),
    index('core_chat_messages_body_trgm_idx').using('gin', table.body.op('gin_trgm_ops')),
    uniqueIndex('core_chat_messages_external_key')
      .on(table.orgId, table.channelId, table.source, table.externalId)
      .where(sql`${table.externalId} is not null`),
    foreignKey({
      columns: [table.channelId],
      foreignColumns: [chatChannels.id],
      name: 'core_chat_messages_channel_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.threadId],
      foreignColumns: [table.id],
      name: 'core_chat_messages_thread_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.replyToId],
      foreignColumns: [table.id],
      name: 'core_chat_messages_reply_to_id_fkey',
    }).onDelete('set null'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'core_chat_messages_user_id_fkey',
    }).onDelete('set null'),
    foreignKey({
      columns: [table.bridgeId],
      foreignColumns: [chatBridges.id],
      name: 'core_chat_messages_bridge_id_fkey',
    }).onDelete('set null'),
    foreignKey({
      columns: [table.automationId],
      foreignColumns: [automations.id],
      name: 'core_chat_messages_automation_id_fkey',
    }).onDelete('set null'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_chat_messages_org_id_fkey',
    }).onDelete('cascade'),
    check('core_chat_messages_kind_check', inList(table.kind, CHAT_MESSAGE_KINDS)),
    check('core_chat_messages_source_check', inList(table.source, CHAT_MESSAGE_SOURCES)),
  ],
);

/**
 * A channel bridged to a channel of another app, through one of the organisation's connections
 * in Settings › Integrations (`connectionId`, of the integration `provider`): the connection
 * holds the tokens. Messages from the app arrive as that integration's `message_received`
 * events, on the connection's subscription (`subscriptionId`, set while the bridge brings
 * messages in). A message that crossed a bridge names it, so relays skip the app it came from.
 */
export const chatBridges = pgTable(
  'chat_bridges',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    channelId: text().notNull(),
    provider: text({ enum: CHAT_BRIDGE_PROVIDERS }).notNull(),
    connectionId: text().notNull(),
    subscriptionId: text(),
    name: text().notNull(),
    direction: text({ enum: CHAT_BRIDGE_DIRECTIONS }).default('both').notNull(),
    status: text({ enum: CHAT_BRIDGE_STATUSES }).default('active').notNull(),
    /** The other app's channel or chat id (Slack `C0…`, a Discord channel, a Telegram chat). */
    externalChannelId: text(),
    lastError: text(),
    lastDeliveredAt: timestamptz(),
    lastReceivedAt: timestamptz(),
    createdBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index('core_chat_bridges_channel_idx').on(table.orgId, table.channelId),
    index('core_chat_bridges_subscription_idx')
      .on(table.subscriptionId)
      .where(sql`${table.subscriptionId} IS NOT NULL`),
    index('core_chat_bridges_connection_idx').on(table.orgId, table.connectionId),
    foreignKey({
      columns: [table.channelId],
      foreignColumns: [chatChannels.id],
      name: 'core_chat_bridges_channel_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.connectionId],
      foreignColumns: [integrationConnections.orgId, integrationConnections.id],
      name: 'core_chat_bridges_connection_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.subscriptionId],
      foreignColumns: [integrationSubscriptions.id],
      name: 'core_chat_bridges_subscription_id_fkey',
    }).onDelete('set null'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_chat_bridges_org_id_fkey',
    }).onDelete('cascade'),
    check('core_chat_bridges_provider_check', inList(table.provider, CHAT_BRIDGE_PROVIDERS)),
    check('core_chat_bridges_direction_check', inList(table.direction, CHAT_BRIDGE_DIRECTIONS)),
    check('core_chat_bridges_status_check', inList(table.status, CHAT_BRIDGE_STATUSES)),
  ],
);

/**
 * A message erxes posted over a bridge, and its id in the other app (a Discord message, Slack's
 * `ts`, a Telegram message id), so an edit or a delete in erxes reaches the copy there.
 */
export const chatBridgePosts = pgTable(
  'chat_bridge_posts',
  {
    orgId: orgIdColumn(),
    bridgeId: text().notNull(),
    messageId: text().notNull(),
    externalId: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.bridgeId], name: 'core_chat_bridge_posts_pkey' }),
    index('core_chat_bridge_posts_bridge_idx').on(table.bridgeId),
    foreignKey({
      columns: [table.bridgeId],
      foreignColumns: [chatBridges.id],
      name: 'core_chat_bridge_posts_bridge_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.messageId],
      foreignColumns: [chatMessages.id],
      name: 'core_chat_bridge_posts_message_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_chat_bridge_posts_org_id_fkey',
    }).onDelete('cascade'),
  ],
);
