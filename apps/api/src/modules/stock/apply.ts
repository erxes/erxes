import { type Db, newId, productInventories, stockBalances, stockLots } from '@erxes/core-db';
import { textArray } from '@erxes/plugin-sdk/filter';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { fail } from '~/http/errors';
import type { NotForSale } from './expired';
import type { Move } from './placing';
import {
  type Amounts,
  EPSILON,
  exactSum,
  PLACE_TARGET,
  type Shelf,
  shelfKey,
  type Spot,
  spotKey,
  sumBy,
} from './spots';

const inventory = productInventories;

type Balance = typeof productInventories.$inferSelect;

/**
 * Locks these products' stock until the transaction ends, in one order, so two writers never
 * wait on each other. A lock on the product, not its rows, holds for its first stock too, when
 * there is no row to lock yet.
 */
export const lockStock = async (client: Db, productIds: string[]) => {
  const ids = [...new Set(productIds)].toSorted();

  if (!ids.length) return;

  await client.execute(
    sql`select pg_advisory_xact_lock(hashtextextended('core_stock:' || current_setting('app.org_id', true) || ':' || id, 0)) from unnest(${textArray(ids)}) with ordinality as ids(id, n) order by n`,
  );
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
      set: {
        count: exactSum(sql`${stockBalances.count}`, sql`excluded.count`),
        updatedAt: sql`now()`,
      },
    })
    .returning();
};

/** The stored amount, 0 when unset, plus the one being inserted. */
const added = (column: PgColumn, name: string) =>
  exactSum(sql`coalesce(${column}, 0)`, sql`excluded.${sql.raw(name)}`);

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
 * sits in expired or held lots (on hand less `soonOut`, `expired` and `held`), and no shelf or
 * lot below 0. Turning its own reservation into a sale takes nothing new, so it always passes.
 */
export const checkTaken = (
  places: { diffs: (Spot & Amounts)[]; after: Balance[]; notForSale: (spot: Spot) => NotForSale },
  shelves: { diffs: (Shelf & Amounts)[]; after: Map<string, number> },
) => {
  for (const diff of places.diffs) {
    const takes = diff.count - diff.soonOut;
    const row = places.after.find((balance) => spotKey(balance) === spotKey(diff));
    const { expired, held } = places.notForSale(diff);
    const free = (row?.remainder ?? 0) - (row?.soonOut ?? 0) - expired - held;

    if (takes < 0 && free < -EPSILON) short(diff, free - takes);
  }

  for (const diff of shelves.diffs) {
    const count = shelves.after.get(shelfKey(diff)) ?? 0;

    if (diff.count < 0 && count < -EPSILON) short(diff, count - diff.count);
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
