import { type Db, productInventories, products } from '@erxes/core-db';
import { inArray } from 'drizzle-orm';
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
      count: sum.count + sign * (row.count ?? 0),
      cost: sum.cost + sign * (row.cost ?? 0),
      soonIn: sum.soonIn + sign * (row.soonIn ?? 0),
      soonOut: sum.soonOut + sign * (row.soonOut ?? 0),
    });
  }

  return sums;
};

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
