import { STOCK_ROWS_MAX } from '@erxes/core-contract';
import { type Db, productInventories, products } from '@erxes/core-db';
import { inArray, type SQL, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';

/** A branch and a department, null for none. */
export interface Place {
  branchId: string | null;
  departmentId: string | null;
}

/** A product in a place. */
export interface Spot extends Place {
  productId: string;
}

/** A product on a shelf and in a lot of a place, null for none. */
export interface Shelf extends Spot {
  locationId: string | null;
  lotId: string | null;
}

/** The amounts a move or a balance carries. */
export interface Amounts {
  count: number;
  cost: number;
  soonIn: number;
  soonOut: number;
}

const zero = (): Amounts => ({ count: 0, cost: 0, soonIn: 0, soonOut: 0 });

/** Decimal places core keeps of an amount, as accounting does: 0.3 − 0.1 − 0.2 is 0, not 3e-17. */
const PLACES = 1e6;

/** The amount at core's precision, never −0. */
export const exact = (amount: number) => Math.round(amount * PLACES) / PLACES || 0;

/** Below core's precision: an amount within this of 0 is 0. */
export const EPSILON = 1e-9;

/** In SQL: `a + b` at core's precision, as `exact` gives it. */
export const exactSum = (a: SQL, b: SQL) => sql`round((${a} + ${b})::numeric, 6)::float8`;

export const spotKey = (spot: Spot) =>
  JSON.stringify([spot.productId, spot.branchId, spot.departmentId]);

export const shelfKey = (shelf: Shelf) =>
  JSON.stringify([
    shelf.productId,
    shelf.branchId,
    shelf.departmentId,
    shelf.locationId,
    shelf.lotId,
  ]);

export const placeKey = (place: Place) => JSON.stringify([place.branchId, place.departmentId]);

/** Whether any amount is not 0. */
export const moves = (amounts: Amounts) =>
  Boolean(amounts.count || amounts.cost || amounts.soonIn || amounts.soonOut);

/** Sums the rows by `key`, each amount times `sign`, onto `sums`. */
export const sumBy = <Row extends Partial<Amounts>>(
  sums: Map<string, Row & Amounts>,
  rows: Row[],
  key: (row: Row) => string,
  sign: 1 | -1,
) => {
  for (const row of rows) {
    const sum = sums.get(key(row)) ?? { ...row, ...zero() };

    sums.set(key(row), {
      ...sum,
      count: exact(sum.count + sign * (row.count ?? 0)),
      cost: exact(sum.cost + sign * (row.cost ?? 0)),
      soonIn: exact(sum.soonIn + sign * (row.soonIn ?? 0)),
      soonOut: exact(sum.soonOut + sign * (row.soonOut ?? 0)),
    });
  }

  return sums;
};

/** The rows of a stock read asked for one past the cap; 400 LIMIT_EXCEEDED when it is past. */
export const allStockRows = <Row>(rows: Row[]) => {
  if (rows.length > STOCK_ROWS_MAX) {
    throw fail(
      'LIMIT_EXCEEDED',
      `More than ${STOCK_ROWS_MAX} stock rows: ask for fewer products or one place`,
    );
  }

  return rows;
};

/** What a stock read asks the database for: one past the cap, to tell a full answer from a cut. */
export const STOCK_ROWS_LIMIT = STOCK_ROWS_MAX + 1;

export const PLACE_TARGET = [
  productInventories.orgId,
  productInventories.productId,
  productInventories.branchId,
  productInventories.departmentId,
];

/** Every given product exists (archived ones too); stock is never written for an unknown id. */
export const checkProducts = async (client: Db, ids: string[]) => {
  const found = await client
    .select({ id: products.id, stockTracking: products.stockTracking })
    .from(products)
    .where(inArray(products.id, ids));

  if (found.length !== ids.length) throw fail('INVALID_PRODUCT', 'Unknown product');

  return new Map(found.map((row) => [row.id, row.stockTracking]));
};
