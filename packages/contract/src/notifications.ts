import { NOTIFICATION_PRIORITIES } from '@erxes/core-db/enums';
import { notifications } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { COMMON_ERRORS, ERRORS } from './errors';
import { createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';
import { EMAIL_NOTIFICATION_KINDS, NotificationDelivery } from './notificationGroups';
import { cursorPageOf, CursorQuery, Id, isoDate, QueryFlag } from './common';
import { AppLink, DedupeKey, EntityType, EventType } from './platform';

export const Notification = createSelectSchema(notifications, {
  id: Id,
  data: z.record(z.string(), z.unknown()),
  readAt: isoDate,
  createdAt: isoDate,
}).pick({
  id: true,
  /** `core` or the plugin that sent it. */
  source: true,
  kind: true,
  title: true,
  body: true,
  link: true,
  /** Details to show when opened; core's `*.updated` kinds carry `{ changes: { field: [before, after] } }`. */
  data: true,
  priority: true,
  /** The plugin's own record it is about. */
  entityType: true,
  entityId: true,
  /** Who it is from: a team member (`actorId` = user id), a plugin (its name) or `system`. */
  actorType: true,
  actorId: true,
  /** Null while unread. */
  readAt: true,
  createdAt: true,
});

export type Notification = z.infer<typeof Notification>;

export const BOT_NOTIFICATION_EVENT = 'core.notification.created';

export const BotNotification = Notification.pick({
  kind: true,
  /** As a member reads it in their inbox. */
  title: true,
  entityType: true,
  entityId: true,
  actorType: true,
  actorId: true,
}).extend({
  userId: Id,
  plugin: z.string(),
  noteId: Id.nullable(),
  noteBody: z.string().nullable(),
  /** The API key an agent acting for the actor called with; null when the actor did it. */
  agentKeyId: z.string().nullable(),
});

export type BotNotification = z.infer<typeof BotNotification>;

export const NotificationInput = createUpdateSchema(notifications, {
  kind: () => EventType,
  title: (title) => title.trim().min(1).max(200),
  body: z.string().trim().max(2000).optional(),
  link: AppLink.optional(),
  data: () =>
    z
      .record(z.string(), z.unknown())
      .refine((value) => JSON.stringify(value).length <= 8_000, 'at most 8 KB'),
  priority: z.enum(NOTIFICATION_PRIORITIES).default('normal'),
  dedupeKey: DedupeKey.optional(),
  entityType: EntityType.optional(),
  entityId: Id.optional(),
})
  .pick({
    /** Must start with the plugin's name: `hr.leave.requested`. */
    kind: true,
    title: true,
    body: true,
    link: true,
    /** Details to show when opened (at most a few KB). */
    data: true,
    priority: true,
    /** Retry-safe: one notification per recipient and key. */
    dedupeKey: true,
    /** The plugin's own record it is about. */
    entityType: true,
    entityId: true,
  })
  .required({ kind: true, title: true })
  .extend({
    /** Team members to notify (active members of the organisation). */
    userIds: z.array(Id).min(1).max(500),
    /** The team member who caused it, if any (shown as the sender). */
    actorUserId: Id.optional(),
  })
  .refine(
    (value) => (value.entityType === undefined) === (value.entityId === undefined),
    'entityType and entityId go together',
  );

export type NotificationInput = z.infer<typeof NotificationInput>;

/**
 * Notifications core sends itself. Members mute any of them, or a plugin's
 * notifications by its name, in their notification settings.
 */
export const CORE_NOTIFICATION_KINDS = [
  'core.customer.assigned',
  'core.customer.updated',
  'core.customer.merged',
  'core.customer.deleted',
  'core.customer.activity',
  'core.company.assigned',
  'core.company.updated',
  'core.company.merged',
  'core.company.deleted',
  'core.company.activity',
  'core.user.role_changed',
  'core.user.password_set',
  'core.note.mentioned',
  'core.chat.mentioned',
  'core.chat.direct',
  'core.chat.agent_reply',
  'core.chat.missed_call',
  'core.assistant.work',
  'core.assistant.reply',
  'core.assistant.escalation',
  'core.assistant.limit',
  'core.automation.message',
  'core.automation.failed',
  'core.automation.finished',
  'core.security.mass_deletion',
  'core.security.alert',
  'core.import.done',
  'core.export.ready',
  'core.security.new_sign_in',
  ...EMAIL_NOTIFICATION_KINDS,
] as const;

export type CoreNotificationKind = (typeof CORE_NOTIFICATION_KINDS)[number];

export const NotificationGroupSetting = z.object({
  key: z.string(),
  label: z.string(),
  /** A plugin's group (its whole inbox). */
  plugin: z.boolean(),
  /** Always on (security). */
  locked: z.boolean(),
  delivery: NotificationDelivery,
});

export const NotificationSettings = z.object({
  groups: z.array(NotificationGroupSetting),
  /** Emails for the groups set to the inbox and email. */
  email: z.boolean(),
  /** Desktop notifications in this member's browsers (each browser also asks permission). */
  browser: z.boolean(),
});

export type NotificationSettings = z.infer<typeof NotificationSettings>;

export const NotificationSettingsChange = z.object({
  groups: z.record(z.string().regex(/^[a-z][a-z0-9_]*$/), NotificationDelivery).optional(),
  email: z.boolean().optional(),
  browser: z.boolean().optional(),
});

/** Some notifications (`ids`), one inbox's (`source`) or all, read or unread. */
export const MarkReadInput = z.object({
  ids: z.array(Id).max(200).optional(),
  source: z.string().trim().max(40).optional(),
  read: z.boolean().default(true),
});

export type MarkReadInput = z.infer<typeof MarkReadInput>;

const { ALWAYS_ON, INVALID_ACTOR, INVALID_OWNER, INVALID_RECIPIENT, INVALID_TYPE } = ERRORS;

/** What these procedures answer with besides the common errors. */
const base = oc.errors({
  ...COMMON_ERRORS,
  /** The signed-in member's inbox. Plugins create notifications with `create`. */
  ALWAYS_ON,
  INVALID_ACTOR,
  INVALID_OWNER,
  INVALID_RECIPIENT,
  INVALID_TYPE,
});

export const notificationsContract = {
  assistantDevice: base
    .route({
      method: 'POST',
      path: '/notifications/assistant-device',
      summary: 'Register or remove an Assistant phone',
      description:
        'Link this installation’s Firebase token to my session, or unlink only my token when disabled',
    })
    .input(
      z.object({
        token: z
          .string()
          .min(20)
          .max(2048)
          .regex(/^[A-Za-z0-9_:-]+$/),
        enabled: z.boolean(),
      }),
    )
    .output(z.object({ ok: z.literal(true) })),
  list: base
    .route({
      method: 'GET',
      path: '/notifications',
      summary: 'List my notifications',
      description: 'My notifications, newest first',
    })
    .input(
      CursorQuery.extend({
        unread: QueryFlag.optional(),
        source: z.string().trim().max(40).optional(),
        priority: z.enum(NOTIFICATION_PRIORITIES).optional(),
        /** A kind, or a prefix ending in `.` or `*` (`core.customer.`). */
        kind: z.string().trim().max(100).optional(),
      }),
    )
    .output(cursorPageOf(Notification)),
  unreadCount: base
    .route({
      method: 'GET',
      path: '/notifications/unread-count',
      summary: 'Count my unread notifications',
      description:
        'My unread notifications, in total and per inbox (core and each plugin); `source` for one inbox',
    })
    .input(z.object({ source: z.string().trim().max(40).optional() }))
    .output(z.object({ count: z.int(), bySource: z.record(z.string(), z.int()) })),
  markRead: base
    .route({
      method: 'POST',
      path: '/notifications/read',
      summary: 'Mark notifications read',
      description:
        'Mark some (`ids`), one inbox’s (`source`) or all of my notifications read, or unread with `read: false`',
    })
    .input(MarkReadInput)
    .output(z.object({ updated: z.int() })),
  remove: base
    .route({
      method: 'DELETE',
      path: '/notifications/{id}',
      summary: 'Remove a notification',
      description: 'Remove one of my notifications',
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
  settings: base
    .route({
      method: 'GET',
      path: '/notifications/settings',
      summary: 'Get my notification settings',
      description: 'My notification settings',
    })
    .output(NotificationSettings),
  updateSettings: base
    .route({
      method: 'PUT',
      path: '/notifications/settings',
      summary: 'Change my notification settings',
      description: 'Where each group of notifications goes, and the email and browser switches',
    })
    .input(NotificationSettingsChange)
    .output(NotificationSettings),
  create: base
    .route({
      method: 'POST',
      path: '/notifications',
      successStatus: 201,
      summary: 'Notify team members',
      description:
        'Notify team members (plugins only). `kind` starts with the plugin name. A bot’s plugin gets only its kind and record at its /events as core.notification.created, never in an inbox or by email. 400 INVALID_RECIPIENT for unknown or inactive members',
    })
    .input(NotificationInput)
    .output(z.object({ created: z.int(), skipped: z.int() })),
};
