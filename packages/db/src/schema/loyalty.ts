import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { LOYALTY_ENTRY_KINDS, LOYALTY_OWNER_TYPES } from '../enums';
import { inList, orgIdColumn, pgTable } from '../table';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';

// Loyalty: core keeps one points ledger for every plugin (decision 62). A programme is one kind
// of points; a customer or company has a balance in each, and every change to a balance is one
// entry. Points are whole numbers, money is minor units. Plugins keep their own rules (what
// earns how much, campaigns, vouchers) and call core to earn, spend and reverse.

const timestamptz = () => timestamp({ withTimezone: true, mode: 'date' });

/** Whole points: signed on entries, summed on balances. */
const points = () => bigint({ mode: 'number' });

/**
 * One of a programme's tiers, lowest first. `minPoints` is on every tier, and the tier follows
 * the points earned, or on none, and `loyalty.setTier` sets it.
 */
export interface LoyaltyTier {
  /** What balances and `setTier` name it by. */
  key: string;
  name: string;
  /** The points earned (earns less their reversals) the tier starts at; null: set by hand. */
  minPoints: number | null;
}

/** One kind of points: what a point is worth, who may use it, when points expire, its tiers. */
export const loyaltyPrograms = pgTable(
  'loyalty_programs',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    name: text().notNull(),
    /** Money one point is worth, in minor units of the organisation's currency (100 = ₮1). */
    pointValue: integer().notNull(),
    /** The plugins that may use it; members use every programme. */
    plugins: text()
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    /** Months an earn's points last; null: they never expire. A change applies to later earns. */
    expiryMonths: integer(),
    tiers: jsonb().$type<LoyaltyTier[]>().default([]).notNull(),
    /** Thresholds count what was earned in the last this many months; null: all time. */
    tierWindowMonths: integer(),
    /** Archived: no earn, spend, adjust or setTier; reversals still go through. */
    archivedAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    // A constraint, not an index: entries and balances reference it in the same migration.
    unique('core_loyalty_programs_org_id_id_key').on(table.orgId, table.id),
    index('core_loyalty_programs_org_created_idx').on(table.orgId, table.createdAt),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_loyalty_programs_org_id_fkey',
    }).onDelete('cascade'),
    check('core_loyalty_programs_point_value_check', sql`${table.pointValue} > 0`),
    check(
      'core_loyalty_programs_months_check',
      sql`coalesce(${table.expiryMonths}, 1) > 0 AND coalesce(${table.tierWindowMonths}, 1) > 0`,
    ),
  ],
);

/**
 * The ledger, append-only: a trigger refuses UPDATE and DELETE, except a merge moving an entry to
 * the owner it merged into (the owner columns only) and the organisation's purge. The same
 * `dedupeKey` from the same source again answers the entry it wrote.
 */
export const loyaltyEntries = pgTable(
  'loyalty_entries',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    programId: text().notNull(),
    ownerType: text({ enum: LOYALTY_OWNER_TYPES }).notNull(),
    ownerId: text().notNull(),
    kind: text({ enum: LOYALTY_ENTRY_KINDS }).notNull(),
    /**
     * Signed points: an earn's more than zero, a spend's and an expiry's less, a reversal's the
     * opposite of what it undoes, an adjustment's not zero, a merge's zero.
     */
    amount: points().notNull(),
    /** An earn's: when its points expire, from the programme's `expiryMonths`; null: never. */
    expiresAt: timestamptz(),
    /** A reversal's: the earn or spend it undoes. */
    reversesId: text(),
    /** The plugin that wrote it, or `core`: members, automations, the daily job and merges. */
    source: text().notNull(),
    /** Unique per source; null for core's expiries and merges, and adjustments without one. */
    dedupeKey: text(),
    /** The record it is for, as its plugin names it (`order`, its id); a merge's: the merged owner. */
    targetType: text(),
    targetId: text(),
    note: text(),
    /** The member who wrote it (an adjustment); null for plugins and core. */
    createdBy: text(),
    createdAt: createdAt(),
  },
  (table) => [
    // A constraint, not an index: a reversal's key references it in the same migration.
    unique('core_loyalty_entries_org_id_id_key').on(table.orgId, table.id),
    uniqueIndex('core_loyalty_entries_dedupe_key')
      .on(table.orgId, table.source, table.dedupeKey)
      .where(sql`${table.dedupeKey} IS NOT NULL`),
    index('core_loyalty_entries_org_owner_idx').on(
      table.orgId,
      table.ownerType,
      table.ownerId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index('core_loyalty_entries_org_target_idx')
      .on(table.orgId, table.targetType, table.targetId)
      .where(sql`${table.targetId} IS NOT NULL`),
    index('core_loyalty_entries_org_reverses_idx')
      .on(table.orgId, table.reversesId)
      .where(sql`${table.reversesId} IS NOT NULL`),
    // The daily job finds the earns that came due across organisations.
    index('core_loyalty_entries_expires_idx')
      .on(table.orgId, table.expiresAt)
      .where(sql`${table.expiresAt} IS NOT NULL`),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_loyalty_entries_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.programId],
      foreignColumns: [loyaltyPrograms.orgId, loyaltyPrograms.id],
      name: 'core_loyalty_entries_program_fkey',
    }),
    foreignKey({
      columns: [table.orgId, table.reversesId],
      foreignColumns: [table.orgId, table.id],
      name: 'core_loyalty_entries_reverses_fkey',
    }),
    check('core_loyalty_entries_owner_type_check', inList(table.ownerType, LOYALTY_OWNER_TYPES)),
    check('core_loyalty_entries_kind_check', inList(table.kind, LOYALTY_ENTRY_KINDS)),
    check(
      'core_loyalty_entries_amount_check',
      sql`CASE ${table.kind} WHEN 'earn' THEN ${table.amount} > 0 WHEN 'spend' THEN ${table.amount} < 0 WHEN 'expire' THEN ${table.amount} < 0 WHEN 'merge' THEN ${table.amount} = 0 ELSE ${table.amount} <> 0 END`,
    ),
    check(
      'core_loyalty_entries_expires_check',
      sql`${table.expiresAt} IS NULL OR ${table.kind} = 'earn'`,
    ),
    check(
      'core_loyalty_entries_reverses_check',
      sql`(${table.kind} = 'reverse') = (${table.reversesId} IS NOT NULL)`,
    ),
    check(
      'core_loyalty_entries_dedupe_check',
      sql`CASE ${table.kind} WHEN 'adjust' THEN true WHEN 'expire' THEN ${table.dedupeKey} IS NULL WHEN 'merge' THEN ${table.dedupeKey} IS NULL ELSE ${table.dedupeKey} IS NOT NULL END`,
    ),
    check(
      'core_loyalty_entries_target_check',
      sql`(${table.targetType} IS NULL) = (${table.targetId} IS NULL)`,
    ),
  ],
);

/**
 * An owner's balance in a programme: the sum of their entries, changed in the same transaction
 * as each entry, under this row's lock. It goes below zero only when a reversed earn was spent
 * already; later earnings pay it off.
 */
export const loyaltyBalances = pgTable(
  'loyalty_balances',
  {
    orgId: orgIdColumn(),
    programId: text().notNull(),
    ownerType: text({ enum: LOYALTY_OWNER_TYPES }).notNull(),
    ownerId: text().notNull(),
    balance: points().default(0).notNull(),
    /** Earns less their reversals: what lifetime thresholds read. */
    earnedLifetime: points().default(0).notNull(),
    /** One of the programme's tier keys; null: none. */
    tier: text(),
    /** When the owner last earned, spent, had points reversed or adjusted. */
    lastActivityAt: timestamptz(),
    /**
     * The daily job's last run that checked this balance: it looks again only when an earn came
     * due or left a tier window since. Null: check at the next run (a merge, a reversed spend).
     */
    dailyCheckedAt: timestamptz(),
  },
  (table) => [
    primaryKey({
      columns: [table.orgId, table.ownerType, table.ownerId, table.programId],
      name: 'core_loyalty_balances_pkey',
    }),
    index('core_loyalty_balances_org_program_idx').on(table.orgId, table.programId),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_loyalty_balances_org_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId, table.programId],
      foreignColumns: [loyaltyPrograms.orgId, loyaltyPrograms.id],
      name: 'core_loyalty_balances_program_fkey',
    }),
    check('core_loyalty_balances_owner_type_check', inList(table.ownerType, LOYALTY_OWNER_TYPES)),
    check('core_loyalty_balances_earned_check', sql`${table.earnedLifetime} >= 0`),
  ],
);
