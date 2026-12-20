import { NO_PLACE, type StockLocationQuery, type StockLotQuery } from '@erxes/core-contract';
import {
  actorOf,
  caller,
  type Db,
  newId,
  stockBalances,
  stockLocations,
  stockLots,
} from '@erxes/core-db';
import { and, asc, eq, gt, ilike, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { fail, notFound } from '~/http/errors';
import { keysetPage, wholeList } from '~/lib/keyset';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { announceStock } from './announce';
import { checkStockPlaces } from './placeRules';

// Shelves (`stockLocations`) members set up in a place, and the lots moves make.

const atPlace = (id: string | undefined, column: PgColumn) =>
  id === undefined ? undefined : id === NO_PLACE ? isNull(column) : eq(column, id);

export const listLocations = async (client: Db, query: z.infer<typeof StockLocationQuery>) => ({
  data: await wholeList((limit) =>
    client
      .select()
      .from(stockLocations)
      .where(
        and(
          atPlace(query.branchId, stockLocations.branchId),
          atPlace(query.departmentId, stockLocations.departmentId),
          query.archived ? undefined : isNull(stockLocations.archivedAt),
        ),
      )
      .orderBy(
        sql`${stockLocations.branchId} asc nulls first`,
        sql`${stockLocations.departmentId} asc nulls first`,
        asc(sql`lower(${stockLocations.name})`),
      )
      .limit(limit),
  ),
});

const findLocation = async (client: Db, id: string) => {
  const [row] = await client.select().from(stockLocations).where(eq(stockLocations.id, id));

  if (!row) throw notFound('Stock location');

  return row;
};

const audited = async <Row extends { id: string; name: string }>(
  client: Db,
  action: string,
  row: Row,
) => {
  await recordAudit(client, {
    action,
    targetType: 'stock_location',
    targetId: row.id,
    targetLabel: row.name,
  });

  return row;
};

export const createLocation = async (
  client: Db,
  input: {
    name: string;
    code?: string | null;
    branchId?: string | null;
    departmentId?: string | null;
  },
) => {
  await checkStockPlaces(client, [input]);

  const row = oneRow(
    await client
      .insert(stockLocations)
      .values({
        id: newId(),
        name: input.name,
        code: input.code ?? null,
        branchId: input.branchId ?? null,
        departmentId: input.departmentId ?? null,
        createdBy: actorOf(caller()).actorId,
      })
      .returning(),
  );

  await audited(client, 'stock_location.created', row);

  return row;
};

export const updateLocation = async (
  client: Db,
  id: string,
  changes: { name?: string; code?: string | null },
) => {
  await findLocation(client, id);

  const row = oneRow(
    await client
      .update(stockLocations)
      .set({ ...changes, updatedAt: sql`now()` })
      .where(eq(stockLocations.id, id))
      .returning(),
  );

  await audited(client, 'stock_location.updated', row);

  return row;
};

/** Archives an empty shelf (409 LOCATION_IN_USE while it holds stock), or restores one. */
export const setLocationArchived = async (client: Db, id: string, archived: boolean) => {
  await findLocation(client, id);

  if (archived) {
    const [held] = await client
      .select({ count: sql<number>`coalesce(sum(abs(${stockBalances.count})), 0)`.mapWith(Number) })
      .from(stockBalances)
      .where(eq(stockBalances.locationId, id));

    if (held?.count) {
      throw fail('LOCATION_IN_USE', 'Move the stock off this shelf first', { count: held.count });
    }
  }

  const row = oneRow(
    await client
      .update(stockLocations)
      .set({ archivedAt: archived ? new Date() : null, updatedAt: sql`now()` })
      .where(eq(stockLocations.id, id))
      .returning(),
  );

  return audited(client, archived ? 'stock_location.archived' : 'stock_location.restored', row);
};

/** How many of each lot are in stock across every place. */
const inStock = (client: Db) =>
  client
    .select({
      lotId: stockBalances.lotId,
      count: sql<number>`sum(${stockBalances.count})`.mapWith(Number).as('count'),
    })
    .from(stockBalances)
    .where(isNotNull(stockBalances.lotId))
    .groupBy(stockBalances.lotId)
    .as('in_stock');

const lotsWithStock = (client: Db) => {
  const stock = inStock(client);

  return client
    .select({
      id: stockLots.id,
      productId: stockLots.productId,
      number: stockLots.number,
      expiresOn: stockLots.expiresOn,
      madeOn: stockLots.madeOn,
      heldAt: stockLots.heldAt,
      holdReason: stockLots.holdReason,
      createdAt: stockLots.createdAt,
      count: sql<number>`coalesce(${stock.count}, 0)`.mapWith(Number).as('count'),
    })
    .from(stockLots)
    .leftJoin(stock, eq(stock.lotId, stockLots.id))
    .as('lots');
};

/**
 * Lots, newest first: a product's, those that expire by a day, by number, those in stock, or those
 * on hold.
 */
export const listLots = (client: Db, query: z.infer<typeof StockLotQuery>) => {
  const rows = lotsWithStock(client);

  return keysetPage(
    client,
    { table: rows, id: rows.id, createdAt: rows.createdAt, countCap: 10_000 },
    and(
      query.productId ? eq(rows.productId, query.productId) : undefined,
      query.number
        ? ilike(rows.number, `${query.number.replaceAll(/[%_\\]/g, '\\$&')}%`)
        : undefined,
      query.expiresBy ? lte(rows.expiresOn, query.expiresBy) : undefined,
      query.inStock ? gt(rows.count, 0) : undefined,
      query.held ? isNotNull(rows.heldAt) : undefined,
    ),
    query,
    (where, orderBy, limit) =>
      client
        .select()
        .from(rows)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );
};

/** The hold `holdReason` asks for: on hold since now (kept when it already was), or released. */
const holdOf = (holdReason: string | null | undefined) => {
  if (holdReason === undefined) return {};

  return holdReason === null
    ? { heldAt: null, holdReason: null }
    : { heldAt: sql`coalesce(${stockLots.heldAt}, now())`, holdReason };
};

/** The audit's name for the change: a hold put on or taken off, else the dates. */
const lotAction = (holdReason: string | null | undefined) => {
  if (holdReason === undefined) return 'stock_lot.updated';

  return holdReason === null ? 'stock_lot.released' : 'stock_lot.held';
};

/**
 * Changes a lot's dates, or puts it on hold (`holdReason`, a recall or a quality check) or takes
 * it off (null). Either changes what is for sale wherever the lot is, so core announces it there.
 */
export const updateLot = async (
  client: Db,
  id: string,
  {
    holdReason,
    ...dates
  }: { expiresOn?: string | null; madeOn?: string | null; holdReason?: string | null },
) => {
  const [updated] = await client
    .update(stockLots)
    .set({ ...dates, ...holdOf(holdReason), updatedAt: sql`now()` })
    .where(eq(stockLots.id, id))
    .returning({ id: stockLots.id, number: stockLots.number });

  if (!updated) throw notFound('Lot');

  await recordAudit(client, {
    action: lotAction(holdReason),
    targetType: 'stock_lot',
    targetId: updated.id,
    targetLabel: updated.number,
    ...(holdReason ? { metadata: { holdReason } } : {}),
  });

  // A new last day of sale or a hold changes what is for sale wherever the lot is.
  await announceStock(
    client,
    await client
      .selectDistinct({
        productId: stockBalances.productId,
        branchId: stockBalances.branchId,
        departmentId: stockBalances.departmentId,
      })
      .from(stockBalances)
      .where(and(eq(stockBalances.lotId, id), ne(stockBalances.count, 0))),
    { source: 'core', docType: 'stock_lot', docId: id },
  );

  const rows = lotsWithStock(client);
  const [row] = await client.select().from(rows).where(eq(rows.id, id));

  return oneRow(row ? [row] : []);
};
