import { type Db, stockBalances, stockLots } from '@erxes/core-db';
import { and, eq, gt, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';
import { localDay, orgTimezone } from '~/lib/orgTime';
import { type Spot, spotKey } from './spots';

/** The day an instant falls on for the organisation in scope: lots expire by its calendar. */
export const orgDay = async (client: Db, at = new Date()) =>
  localDay(await orgTimezone(client), at);

/** What a place holds on hand but not for sale: in lots on hold, and in lots past their day. */
export interface NotForSale {
  expired: number;
  held: number;
}

/**
 * What each product holds in lots not for sale on `day`, by place: on hold (`held`), else past
 * their last day of sale (`expired`). Only shelves that hold some count; one below 0 is owed.
 */
export const notForSaleByPlace = async (
  client: Db,
  productIds: string[],
  day: string,
): Promise<(Spot & NotForSale)[]> => {
  if (!productIds.length) return [];

  const held = isNotNull(stockLots.heldAt);

  return client
    .select({
      productId: stockBalances.productId,
      branchId: stockBalances.branchId,
      departmentId: stockBalances.departmentId,
      expired:
        sql<number>`coalesce(sum(${stockBalances.count}) filter (where not ${held}), 0)`.mapWith(
          Number,
        ),
      held: sql<number>`coalesce(sum(${stockBalances.count}) filter (where ${held}), 0)`.mapWith(
        Number,
      ),
    })
    .from(stockBalances)
    .innerJoin(stockLots, eq(stockLots.id, stockBalances.lotId))
    .where(
      and(
        inArray(stockBalances.productId, productIds),
        or(held, lt(stockLots.expiresOn, day)),
        gt(stockBalances.count, 0),
      ),
    )
    .groupBy(stockBalances.productId, stockBalances.branchId, stockBalances.departmentId);
};

/** The amounts not for sale by `spotKey`: 0 each for a place with none. */
export const notForSaleLookup = (rows: (Spot & NotForSale)[]) => {
  const byKey = new Map(rows.map((row) => [spotKey(row), row]));

  return (spot: Spot): NotForSale => {
    const row = byKey.get(spotKey(spot));

    return { expired: row?.expired ?? 0, held: row?.held ?? 0 };
  };
};
