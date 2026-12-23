import type {
  APPEARANCE_FRAME_COLORS,
  APPEARANCE_LAYOUTS,
  APPEARANCE_NAV_POSITIONS,
} from '../appearanceEnums';
import { type NOTIFICATION_DELIVERIES, USER_KINDS, USER_STATUSES } from '../enums';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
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
import { organizations } from './organizations';
import { plugins } from './plugins';
import { secrets } from './secrets';

/**
 * Roles of an organisation: named sets of permissions (`contacts.delete`,
 * `hr.leave.approve`). Built in: `owner` (everything, including owner-only
 * actions), `admin` (`*`: everything but owner-only) and `member` (editable).
 * Custom roles have keys `r_<id>`.
 */
export const roles = pgTable(
  'roles',
  {
    orgId: orgIdColumn(),
    key: text().notNull(),
    name: text().notNull(),
    description: text(),
    /** Permission actions; `*` means every grantable one. */
    permissions: text()
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    /** Actions this role can give to other team members. */
    grantablePermissions: text()
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    builtin: boolean().default(false).notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.key], name: 'core_roles_pkey' }),
    check(
      'core_roles_grantable_subset',
      sql`'*' = ANY(${table.permissions}) OR ${table.permissions} @> ${table.grantablePermissions}`,
    ),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_roles_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

/** Team members of an organisation. */
export const users = pgTable(
  'users',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    /** How they sign in; optional for a member who doesn't. */
    email: text(),
    /**
     * Signs in to erxes. Off for people the organisation keeps on its team without an
     * account (workers who only use a plugin's own app, such as HR's): they count for
     * branches, departments and records, not for seats.
     */
    canSignIn: boolean().default(true).notNull(),
    username: text(),
    /** Display name; kept in step with first/middle/last name. */
    fullName: text(),
    avatarUrl: text(),
    // Profile details, as old erxes `users.details`.
    firstName: text(),
    middleName: text(),
    lastName: text(),
    shortName: text(),
    employeeId: text(),
    /** The member's code (3.x `users.code`): accounting prints it as a voucher's party code. */
    code: text(),
    phone: text(),
    birthDate: date({ mode: 'string' }),
    workStartedDate: date({ mode: 'string' }),
    description: text(),
    /** Social links by name (facebook, website, …). */
    links: jsonb().$type<Record<string, string>>().default({}).notNull(),
    /** The member's role (`core_roles.key` in the organisation): owner, admin, member or a custom one. */
    role: text().default('member').notNull(),
    status: text({ enum: USER_STATUSES }).default('invited').notNull(),
    kind: text({ enum: USER_KINDS }).default('member').notNull(),
    plugin: text(),
    offWithPlugin: boolean().default(false).notNull(),
    /** Set by the sign-in slice; never returned by the API. */
    passwordHash: text(),
    /**
     * Sessions carry this number; raising it (password change or reset,
     * disable, enable, "sign out everywhere") ends every session issued before.
     */
    sessionVersion: integer().default(1).notNull(),
    totpSecretId: text(),
    totpPendingSecretId: text(),
    totpEnabledAt: timestamp({ withTimezone: true, mode: 'date' }),
    /** The last 30-second step a code was accepted for: a code works once. */
    totpLastStep: integer(),
    /** SHA-256 hashes of unused recovery codes. */
    recoveryCodes: text().array(),
    invitedBy: text(),
    isSupport: boolean().default(false).notNull(),
    /**
     * The member's notification choices: `muted` lists kinds
     * (`core.customer.updated`) or whole sources (`hr`) they don't want.
     */
    notificationSettings: jsonb()
      .$type<{
        muted?: string[];
        groups?: Record<string, (typeof NOTIFICATION_DELIVERIES)[number]>;
        email?: boolean;
        browser?: boolean;
      }>()
      .default({})
      .notNull(),
    /** The member's layout around the app, kept on the account so every device shows it. */
    appearance: jsonb()
      .$type<{
        layout?: (typeof APPEARANCE_LAYOUTS)[number];
        navPosition?: (typeof APPEARANCE_NAV_POSITIONS)[number];
        frameColor?: (typeof APPEARANCE_FRAME_COLORS)[number];
        animate?: boolean;
        startPage?: string | null;
      }>()
      .default({})
      .notNull(),
    /** Finished the welcome steps (any browser); null shows them at the next sign-in. */
    onboardedAt: timestamp({ withTimezone: true, mode: 'date' }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (table) => [
    // Sign-in finds a member by email before the organisation is known.
    index('core_users_email_idx').on(sql`lower(${table.email})`),
    uniqueIndex('core_users_org_email_key').on(table.orgId, sql`lower(${table.email})`),
    index('core_users_org_status_idx').on(table.orgId, table.status),
    index('core_users_org_avatar_idx')
      .on(table.orgId, sql`md5(${table.avatarUrl})`)
      .where(sql`${table.avatarUrl} is not null`),
    check('core_users_kind_check', inList(table.kind, USER_KINDS)),
    check(
      'core_users_agent_check',
      sql`${table.kind} = 'member' OR (NOT ${table.canSignIn} AND ${table.role} <> 'owner')`,
    ),
    check(
      'core_users_bot_check',
      sql`(${table.kind} = 'bot') = (${table.plugin} IS NOT NULL) AND (${table.kind} <> 'bot' OR ${table.role} = 'member') AND (NOT ${table.offWithPlugin} OR (${table.kind} = 'bot' AND ${table.status} = 'disabled'))`,
    ),
    index('core_users_org_plugin_idx')
      .on(table.orgId, table.plugin)
      .where(sql`${table.plugin} is not null`),
    foreignKey({
      columns: [table.plugin],
      foreignColumns: [plugins.name],
      name: 'core_users_plugin_fkey',
    }),
    // Keyset paging, newest first.
    index('core_users_org_created_idx').on(table.orgId, table.createdAt.desc(), table.id.desc()),
    index('core_users_totp_secret_idx')
      .on(table.totpSecretId)
      .where(sql`${table.totpSecretId} is not null`),
    index('core_users_totp_pending_secret_idx')
      .on(table.totpPendingSecretId)
      .where(sql`${table.totpPendingSecretId} is not null`),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_users_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.role],
      foreignColumns: [roles.orgId, roles.key],
      name: 'core_users_role_fkey',
    }),
    foreignKey({
      columns: [table.totpSecretId],
      foreignColumns: [secrets.id],
      name: 'core_users_totp_secret_id_fkey',
    }),
    foreignKey({
      columns: [table.totpPendingSecretId],
      foreignColumns: [secrets.id],
      name: 'core_users_totp_pending_secret_id_fkey',
    }),
    check('core_users_status_check', inList(table.status, USER_STATUSES)),
    // Whoever signs in has an email, and only they are invited.
    check(
      'core_users_sign_in_check',
      sql`not ${table.canSignIn} and ${table.status} <> 'invited' or ${table.canSignIn} and ${table.email} is not null`,
    ),
  ],
);
