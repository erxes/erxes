import { NO_PLACE, type StockMoveLine } from '@erxes/core-contract';
import { caller, type Db, newId, orgUnits, productInventories, products } from '@erxes/core-db';
import { and, asc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { unique } from '~/lib/contacts';
import { lockStock } from '~/modules/stock/apply';
import {
  type NotForSale,
  notForSaleByPlace,
  notForSaleLookup,
  orgDay,
} from '~/modules/stock/expired';
import { checkManualAdjustment } from '~/modules/stock/placeRules';
import { allStockRows, checkProducts, STOCK_ROWS_LIMIT } from '~/modules/stock/spots';
import { applyDocument } from '~/modules/stock/stockMoves.service';

/** A branch and a department; one left out is none, as 3.x's `_` key. */
export interface Place {
  branchId?: string;
  departmentId?: string;
}

const inventory = productInventories;

/** The column is the id; none or `NO_PLACE` is a null column. */
const atId = (column: PgColumn, id: string | undefined) =>
  id && id !== NO_PLACE ? eq(column, id) : isNull(column);

/** The rows of that one place, `NO_PLACE` naming no branch or no department. */
const atPlace = ({ branchId, departmentId }: Place) =>
  and(atId(inventory.branchId, branchId), atId(inventory.departmentId, departmentId));

/** A place is named when either id is: 3.x read `product.inventories[branch][department]` then. */
const namesPlace = ({ branchId, departmentId }: Place) => Boolean(branchId || departmentId);

/** The column is one of the ids; `NO_PLACE` among them is a null column. */
const inPlaces = (column: PgColumn, ids: string[] | undefined) => {
  if (!ids?.length) return undefined;

  const named = ids.filter((id) => id !== NO_PLACE);

  return or(
    named.length ? inArray(column, named) : undefined,
    ids.includes(NO_PLACE) ? isNull(column) : undefined,
  );
};

/** 0 for a null amount, as 3.x read an unset one. */
const total = (column: PgColumn) =>
  sql<number>`coalesce(sum(coalesce(${column}, 0)), 0)`.mapWith(Number);

/** What the products hold in expired and held lots today, by place. */
const notForSaleToday = async (client: Db, ids: string[]) =>
  notForSaleByPlace(client, ids, await orgDay(client));

/**
 * The products' rows, each with what is in expired and held lots: every place, or the one named;
 * by product, the no-branch place first.
 */
export const listInventories = async (client: Db, query: Place & { productIds: string[] }) => {
  const ids = unique(query.productIds);

  if (!ids.length) return { data: [] };

  const rows = await client
    .select()
    .from(inventory)
    .where(and(inArray(inventory.productId, ids), namesPlace(query) ? atPlace(query) : undefined))
    .orderBy(
      asc(inventory.productId),
      sql`${inventory.branchId} asc nulls first`,
      sql`${inventory.departmentId} asc nulls first`,
    )
    .limit(STOCK_ROWS_LIMIT);

  const notForSale = notForSaleLookup(await notForSaleToday(client, ids));

  return { data: allStockRows(rows).map((row) => ({ ...row, ...notForSale(row) })) };
};

/** Whether a place's id is among `ids` (`NO_PLACE` for none); every place when none are given. */
const amongIds = (id: string | null, ids: string[] | undefined) =>
  !ids?.length || ids.includes(id ?? NO_PLACE);

/** The place's columns: an id left out or `NO_PLACE` is null. */
const placeColumns = (place: Place) => ({
  branchId: place.branchId && place.branchId !== NO_PLACE ? place.branchId : null,
  departmentId: place.departmentId && place.departmentId !== NO_PLACE ? place.departmentId : null,
});

/** A line of a document at one place: no shelf, no lot. */
type PlaceLine = Pick<StockMoveLine, 'productId' | 'count' | 'cost' | 'soonIn' | 'soonOut'>;

/** The place's rows of these products, made empty where there is none, locked. */
const rowsAt = async (client: Db, place: Place, productIds: string[]) => {
  await client
    .insert(inventory)
    .values(
      productIds.map((productId) => ({
        id: newId(),
        productId,
        ...placeColumns(place),
        remainder: 0,
        cost: 0,
        soonIn: 0,
        soonOut: 0,
      })),
    )
    .onConflictDoNothing();

  return client
    .select()
    .from(inventory)
    .where(and(inArray(inventory.productId, productIds), atPlace(place)))
    .orderBy(asc(inventory.productId))
    .for('update');
};

/** Moves the place's stock by `lines` as one document of the calling plugin's, so a move explains it. */
const moveBy = async (client: Db, docType: string, place: Place, lines: PlaceLine[]) => {
  await applyDocument(client, caller('plugin').plugin, {
    docType,
    docId: newId(),
    version: 0,
    lines: lines.map((line) => ({ ...line, ...place })),
  });

  return { data: await rowsAt(client, place, [...new Set(lines.map((line) => line.productId))]) };
};

/** How far an amount moves to reach `to`; one left out goes to 0. */
const diff = (to: number | undefined, from: number | null | undefined) => (to ?? 0) - (from ?? 0);

/**
 * 3.x's `setInventories`: each amount set, an amount left out or 0 to 0. The difference is an
 * `inventorySet` document's moves. A product twice takes its last line.
 */
export const setInventories = async (
  client: Db,
  input: Place & {
    items: {
      productId: string;
      remainder?: number;
      cost?: number;
      soonIn?: number;
      soonOut?: number;
    }[];
  },
) => {
  await checkManualAdjustment(client);

  const items = [...new Map(input.items.map((item) => [item.productId, item])).values()];

  await checkProducts(
    client,
    items.map((item) => item.productId),
  );
  // Before the rows: a document takes the same locks first, so the two never wait on each other.
  await lockStock(
    client,
    items.map((item) => item.productId),
  );

  const before = new Map(
    (
      await rowsAt(
        client,
        input,
        items.map((item) => item.productId),
      )
    ).map((row) => [row.productId, row]),
  );

  return moveBy(
    client,
    'inventorySet',
    input,
    items.map((item) => {
      const row = before.get(item.productId);

      return {
        productId: item.productId,
        count: diff(item.remainder, row?.remainder),
        cost: diff(item.cost, row?.cost),
        soonIn: diff(item.soonIn, row?.soonIn),
        soonOut: diff(item.soonOut, row?.soonOut),
      };
    }),
  );
};

/**
 * 3.x's `increaseInventories`: adds each diff (0 when left out) as an `inventoryIncrease`
 * document's moves, so concurrent writers each add theirs. A product twice adds both lines.
 */
export const increaseInventories = async (
  client: Db,
  input: Place & {
    items: {
      productId: string;
      diffCount?: number;
      diffCost?: number;
      diffSoonIn?: number;
      diffSoonOut?: number;
    }[];
  },
) => {
  await checkManualAdjustment(client);

  return moveBy(
    client,
    'inventoryIncrease',
    input,
    input.items.map((item) => ({
      productId: item.productId,
      count: item.diffCount,
      cost: item.diffCost,
      soonIn: item.diffSoonIn,
      soonOut: item.diffSoonOut,
    })),
  );
};

/**
 * 3.x's `product.remainder`: the named place's amounts (null where it has none), else the sums
 * over the places in `branchIds` and `departmentIds` (every place when left out). Unknown
 * products are left out; the rest keep the order asked.
 */
export const productRemainders = async (
  client: Db,
  query: Place & { ids: string[]; branchIds?: string[]; departmentIds?: string[] },
) => {
  const ids = unique(query.ids);

  if (!ids.length) return { data: [] };

  const joined = namesPlace(query)
    ? and(eq(inventory.productId, products.id), atPlace(query))
    : and(
        eq(inventory.productId, products.id),
        inPlaces(inventory.branchId, query.branchIds),
        inPlaces(inventory.departmentId, query.departmentIds),
      );

  const rows = namesPlace(query)
    ? await client
        .select({
          productId: products.id,
          remainder: inventory.remainder,
          cost: inventory.cost,
          soonIn: inventory.soonIn,
          soonOut: inventory.soonOut,
        })
        .from(products)
        .leftJoin(inventory, joined)
        .where(inArray(products.id, ids))
    : await client
        .select({
          productId: products.id,
          remainder: total(inventory.remainder),
          cost: total(inventory.cost),
          soonIn: total(inventory.soonIn),
          soonOut: total(inventory.soonOut),
        })
        .from(products)
        .leftJoin(inventory, joined)
        .where(inArray(products.id, ids))
        .groupBy(products.id);

  const notForSale = (await notForSaleToday(client, ids)).filter((row) =>
    namesPlace(query)
      ? row.branchId === placeColumns(query).branchId &&
        row.departmentId === placeColumns(query).departmentId
      : amongIds(row.branchId, query.branchIds) && amongIds(row.departmentId, query.departmentIds),
  );

  const sumOf = (productId: string, amount: keyof NotForSale) =>
    notForSale.reduce((sum, row) => (row.productId === productId ? sum + row[amount] : sum), 0);

  const byId = new Map(
    rows.map((row) => [
      row.productId,
      {
        ...row,
        expired: row.remainder === null ? null : sumOf(row.productId, 'expired'),
        held: row.remainder === null ? null : sumOf(row.productId, 'held'),
      },
    ]),
  );

  return { data: ids.flatMap((id) => byId.get(id) ?? []) };
};

/**
 * 3.x's `toProductStockView`: the total and each branch's total over its departments, with the
 * branch's name ('' once it is gone); stock with no branch counts only in the total. Cost and
 * expired or held lots never show. Unknown products are left out; the rest keep the order asked.
 */
export const productStock = async (client: Db, ids: string[]) => {
  const wanted = unique(ids);

  if (!wanted.length) return { data: [] };

  const found = await client
    .select({ id: products.id })
    .from(products)
    .where(inArray(products.id, wanted));

  const totals = await client
    .select({
      productId: inventory.productId,
      branchId: inventory.branchId,
      remainder: total(inventory.remainder),
    })
    .from(inventory)
    .where(inArray(inventory.productId, wanted))
    .groupBy(inventory.productId, inventory.branchId);

  const notForSale = await notForSaleToday(client, wanted);

  // A customer never hears of what is in expired or held lots.
  const byBranch = totals.map((row) => ({
    ...row,
    remainder: notForSale.reduce(
      (left, lot) =>
        lot.productId === row.productId && lot.branchId === row.branchId
          ? left - lot.expired - lot.held
          : left,
      row.remainder,
    ),
  }));

  const branchIds = unique(byBranch.map((row) => row.branchId));

  const names = new Map(
    (branchIds.length
      ? await client
          .select({ id: orgUnits.id, name: orgUnits.name })
          .from(orgUnits)
          .where(inArray(orgUnits.id, branchIds))
      : []
    ).map((unit) => [unit.id, unit.name]),
  );

  const known = new Set(found.map((row) => row.id));

  const data = wanted
    .filter((id) => known.has(id))
    .map((productId) => {
      const rows = byBranch.filter((row) => row.productId === productId);

      return {
        productId,
        stockTracked: rows.length > 0,
        remainder: rows.reduce((sum, row) => sum + row.remainder, 0),
        branches: rows
          .flatMap(({ branchId, remainder }) =>
            branchId ? [{ branchId, name: names.get(branchId) ?? '', remainder }] : [],
          )
          .toSorted((a, b) => a.name.localeCompare(b.name) || a.branchId.localeCompare(b.branchId)),
      };
    });

  return { data };
};

/**
 * `products.list`'s stock filter: in the named place, a set remainder within the bounds (3.x's
 * `$exists`); else the total over every place, 0 for a product without stock.
 */
export const remainderFilter = (
  query: Place & { minRemainder?: number; maxRemainder?: number },
): SQL | undefined => {
  const { minRemainder: min, maxRemainder: max } = query;

  if (min === undefined && max === undefined) return undefined;

  if (namesPlace(query)) {
    return sql`exists (select 1 from ${inventory} where ${and(
      eq(inventory.productId, products.id),
      atPlace(query),
      sql`${inventory.remainder} is not null`,
      min === undefined ? undefined : sql`${inventory.remainder} >= ${min}`,
      max === undefined ? undefined : sql`${inventory.remainder} <= ${max}`,
    )})`;
  }

  const sum = sql`(select coalesce(sum(coalesce(${inventory.remainder}, 0)), 0) from ${inventory} where ${inventory.productId} = ${products.id})`;

  return and(
    min === undefined ? undefined : sql`${sum} >= ${min}`,
    max === undefined ? undefined : sql`${sum} <= ${max}`,
  );
};
