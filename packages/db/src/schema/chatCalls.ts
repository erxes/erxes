import { CHAT_CALL_KINDS, CHAT_CALL_STATES } from '../enums';
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { inList, orgIdColumn, pgTable } from '../table';
import { chatChannels } from './chat';
import { createdAt } from './common';
import { organizations } from './organizations';
import { users } from './users';

const timestamptz = () => timestamp({ withTimezone: true, mode: 'date' });

/**
 * A voice or video call in a direct or group conversation, one at a time. `meetingId` is its
 * meeting at Cloudflare RealtimeKit, which carries the sound and picture.
 */
export const chatCalls = pgTable(
  'chat_calls',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    channelId: text().notNull(),
    kind: text({ enum: CHAT_CALL_KINDS }).notNull(),
    meetingId: text().notNull(),
    startedBy: text().notNull(),
    /** When someone else joined; null while it rings, and on a missed call. */
    answeredAt: timestamptz(),
    endedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('core_chat_calls_live_key')
      .on(table.orgId, table.channelId)
      .where(sql`${table.endedAt} is null`),
    foreignKey({
      columns: [table.channelId],
      foreignColumns: [chatChannels.id],
      name: 'core_chat_calls_channel_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.startedBy],
      foreignColumns: [users.id],
      name: 'core_chat_calls_started_by_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_chat_calls_org_id_fkey',
    }).onDelete('cascade'),
    check('core_chat_calls_kind_check', inList(table.kind, CHAT_CALL_KINDS)),
  ],
);

/** Whom a call rings and who is in it. */
export const chatCallPeople = pgTable(
  'chat_call_people',
  {
    orgId: orgIdColumn(),
    callId: text().notNull(),
    userId: text().notNull(),
    state: text({ enum: CHAT_CALL_STATES }).default('ringing').notNull(),
    /** The last sign of life of someone in the call; without one for a while, they left. */
    seenAt: timestamptz(),
  },
  (table) => [
    primaryKey({ columns: [table.callId, table.userId], name: 'core_chat_call_people_pkey' }),
    index('core_chat_call_people_user_idx').on(table.orgId, table.userId, table.state),
    foreignKey({
      columns: [table.callId],
      foreignColumns: [chatCalls.id],
      name: 'core_chat_call_people_call_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: 'core_chat_call_people_user_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_chat_call_people_org_id_fkey',
    }).onDelete('cascade'),
    check('core_chat_call_people_state_check', inList(table.state, CHAT_CALL_STATES)),
  ],
);
