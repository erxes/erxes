import { type Db, stockBalances, stockLots } from '@erxes/core-db';
import { and, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import { localDay, orgTimezone } from '~/lib/orgTime';
import { type Spot, spotKey } from './spots';

/** The day an instant falls on for the organisation in scope: lots expire by its calendar. */
export const orgDay = async (client: Db, at = new Date()) =>
  localDay(await orgTimezone(client), at);

/**
 * What each product holds in lots past their last day of sale on `day`, by place: on hand, but
 * not for sale. Only shelves that hold some count; one below 0 is owed, not expired.
 */
export const expiredByPlace = async (
  client: Db,
  productIds: string[],
  day: string,
): Promise<(Spot & { expired: number })[]> => {
  if (!productIds.length) return [];

  return client
    .select({
      productId: stockBalances.productId,
      branchId: stockBalances.branchId,
      departmentId: stockBalances.departmentId,
      expired: sql<number>`sum(${stockBalances.count})`.mapWith(Number),
    })
    .from(stockBalances)
    .innerJoin(stockLots, eq(stockLots.id, stockBalances.lotId))
    .where(
      and(
        inArray(stockBalances.productId, productIds),
        lt(stockLots.expiresOn, day),
        gt(stockBalances.count, 0),
      ),
    )
    .groupBy(stockBalances.productId, stockBalances.branchId, stockBalances.departmentId);
};

/** The expired amounts by `spotKey`: 0 for a place with none. */
export const expiredLookup = (rows: (Spot & { expired: number })[]) => {
  const byKey = new Map(rows.map((row) => [spotKey(row), row.expired]));

  return (spot: Spot) => byKey.get(spotKey(spot)) ?? 0;
};
