import { type Db, newId, productInventories, stockBalances, stockLots } from '@erxes/core-db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { fail } from '~/http/errors';
import type { Move } from './placing';
import {
  type Amounts,
  PLACE_TARGET,
  type Shelf,
  shelfKey,
  type Spot,
  spotKey,
  sumBy,
} from './spots';

const inventory = productInventories;

type Balance = typeof productInventories.$inferSelect;

/** Locks the shelves of these products, in one order, so two documents never wait on each other. */
export const lockShelves = async (client: Db, productIds: string[]) => {
  if (!productIds.length) return;

  await client
    .select({ id: stockBalances.id })
    .from(stockBalances)
    .where(inArray(stockBalances.productId, productIds))
    .orderBy(stockBalances.id)
    .for('update');
};

/** Adds the moves' counts, times `sign`, to their shelves; answers the shelves' counts after. */
export const addToShelves = async (client: Db, rows: Move[], sign: 1 | -1) => {
  const sums = [...sumBy<Move>(new Map(), rows, shelfKey, sign).values()].filter(
    (sum) => sum.count,
  );

  if (!sums.length) return [];

  return client
    .insert(stockBalances)
    .values(
      sums
        .toSorted((a, b) => shelfKey(a).localeCompare(shelfKey(b)))
        .map((sum) => ({
          id: newId(),
          productId: sum.productId,
          branchId: sum.branchId,
          departmentId: sum.departmentId,
          locationId: sum.locationId,
          lotId: sum.lotId,
          count: sum.count,
        })),
    )
    .onConflictDoUpdate({
      target: [
        stockBalances.orgId,
        stockBalances.productId,
        stockBalances.branchId,
        stockBalances.departmentId,
        stockBalances.locationId,
        stockBalances.lotId,
      ],
      set: { count: sql`${stockBalances.count} + excluded.count`, updatedAt: sql`now()` },
    })
    .returning();
};

/** The stored amount, 0 when unset, plus the one being inserted. */
const added = (column: PgColumn, name: string) =>
  sql`coalesce(${column}, 0) + excluded.${sql.raw(name)}`;

/** Adds each difference to its place's balance, in a fixed order; answers the balances. */
export const addToPlaces = async (client: Db, diffs: (Spot & Amounts)[]) => {
  if (!diffs.length) return [];

  return client
    .insert(inventory)
    .values(
      diffs
        .toSorted((a, b) => spotKey(a).localeCompare(spotKey(b)))
        .map((diff) => ({
          id: newId(),
          productId: diff.productId,
          branchId: diff.branchId,
          departmentId: diff.departmentId,
          remainder: diff.count,
          cost: diff.cost,
          soonIn: diff.soonIn,
          soonOut: diff.soonOut,
        })),
    )
    .onConflictDoUpdate({
      target: PLACE_TARGET,
      set: {
        remainder: added(inventory.remainder, 'remainder'),
        cost: added(inventory.cost, 'cost'),
        soonIn: added(inventory.soonIn, 'soon_in'),
        soonOut: added(inventory.soonOut, 'soon_out'),
        updatedAt: sql`now()`,
      },
    })
    .returning();
};

const short = (
  spot: Spot & Partial<Pick<Shelf, 'locationId' | 'lotId'>>,
  remainder: number,
): never => {
  throw fail('INSUFFICIENT_STOCK', 'Not enough in stock', {
    productId: spot.productId,
    branchId: spot.branchId,
    departmentId: spot.departmentId,
    locationId: spot.locationId ?? null,
    lotId: spot.lotId ?? null,
    remainder,
  });
};

/**
 * `requireStock`: what the document takes leaves no place below what others reserved and what
 * sits in expired lots (on hand less `soonOut` and `expired`), and no shelf or lot below 0.
 * Turning its own reservation into a sale takes nothing new, so it always passes.
 */
export const checkTaken = (
  places: { diffs: (Spot & Amounts)[]; after: Balance[]; expired: (spot: Spot) => number },
  shelves: { diffs: (Shelf & Amounts)[]; after: Map<string, number> },
) => {
  for (const diff of places.diffs) {
    const takes = diff.count - diff.soonOut;
    const row = places.after.find((balance) => spotKey(balance) === spotKey(diff));
    const free = (row?.remainder ?? 0) - (row?.soonOut ?? 0) - places.expired(diff);

    if (takes < 0 && free < 0) short(diff, free - takes);
  }

  for (const diff of shelves.diffs) {
    const count = shelves.after.get(shelfKey(diff)) ?? 0;

    if (diff.count < 0 && count < 0) short(diff, count - diff.count);
  }
};

/** 409 SERIAL_IN_STOCK when a serial number that came in is in stock more than once. */
export const checkSerials = async (client: Db, rows: Move[], serial: Set<string>) => {
  const lotIds = [
    ...new Set(
      rows.flatMap((row) => (row.count > 0 && serial.has(row.productId) && row.lotId) || []),
    ),
  ];

  if (!lotIds.length) return;

  const [twice] = await client
    .select({ productId: stockLots.productId, number: stockLots.number })
    .from(stockBalances)
    .innerJoin(stockLots, eq(stockLots.id, stockBalances.lotId))
    .where(and(inArray(stockBalances.lotId, lotIds)))
    .groupBy(stockLots.productId, stockLots.number)
    .having(sql`sum(${stockBalances.count}) > 1`)
    .limit(1);

  if (twice) throw fail('SERIAL_IN_STOCK', 'This serial number is in stock already', twice);
};
