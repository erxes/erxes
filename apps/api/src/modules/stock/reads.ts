import {
  NO_PLACE,
  type StockBalanceQuery,
  type StockMoveQuery,
  type StockTotalQuery,
} from '@erxes/core-contract';
import {
  type Db,
  stockBalances,
  stockDocuments,
  stockLocations,
  stockLots,
  stockMoves,
} from '@erxes/core-db';
import { and, asc, eq, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { keysetPage } from '~/lib/keyset';
import { allStockRows, STOCK_ROWS_LIMIT } from './spots';

/** The column is the id, or null for `_`. */
const atId = (column: PgColumn, id: string | undefined) =>
  id === undefined ? undefined : id === NO_PLACE ? isNull(column) : eq(column, id);

/** Moves with their document's fields and lot, so filters and paging read one row. */
const movesWithDocuments = (client: Db) =>
  client
    .select({
      id: stockMoves.id,
      productId: stockMoves.productId,
      branchId: stockMoves.branchId,
      departmentId: stockMoves.departmentId,
      locationId: stockMoves.locationId,
      lotId: stockMoves.lotId,
      lotNumber: stockLots.number,
      expiresOn: stockLots.expiresOn,
      count: stockMoves.count,
      cost: stockMoves.cost,
      soonIn: stockMoves.soonIn,
      soonOut: stockMoves.soonOut,
      date: stockMoves.date,
      createdAt: stockMoves.createdAt,
      source: stockDocuments.source,
      docType: stockDocuments.docType,
      docId: stockDocuments.docId,
      version: stockDocuments.version,
    })
    .from(stockMoves)
    .innerJoin(stockDocuments, eq(stockDocuments.id, stockMoves.documentId))
    .leftJoin(stockLots, eq(stockLots.id, stockMoves.lotId))
    .as('moves');

/** Stock moves, newest first, by product, place, shelf, lot, plugin or document. */
export const listStockMoves = (client: Db, query: z.infer<typeof StockMoveQuery>) => {
  const rows = movesWithDocuments(client);

  const filters = and(
    query.productId ? eq(rows.productId, query.productId) : undefined,
    atId(rows.branchId, query.branchId),
    atId(rows.departmentId, query.departmentId),
    atId(rows.locationId, query.locationId),
    atId(rows.lotId, query.lotId),
    query.source ? eq(rows.source, query.source) : undefined,
    query.docType ? eq(rows.docType, query.docType) : undefined,
    query.docId ? eq(rows.docId, query.docId) : undefined,
    query.asOf ? lte(rows.date, new Date(query.asOf)) : undefined,
  );

  return keysetPage(
    client,
    { table: rows, id: rows.id, createdAt: rows.createdAt, countCap: 10_000 },
    filters,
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

const sumOf = (column: PgColumn) => sql<number>`coalesce(sum(${column}), 0)`.mapWith(Number);

/** The moves summed by product and place: a balance as of a day, or one plugin's share. */
export const stockTotals = async (client: Db, query: z.infer<typeof StockTotalQuery>) => {
  if (!query.productIds.length) return { data: [] };

  const data = await client
    .select({
      productId: stockMoves.productId,
      branchId: stockMoves.branchId,
      departmentId: stockMoves.departmentId,
      count: sumOf(stockMoves.count),
      cost: sumOf(stockMoves.cost),
      soonIn: sumOf(stockMoves.soonIn),
      soonOut: sumOf(stockMoves.soonOut),
    })
    .from(stockMoves)
    .innerJoin(stockDocuments, eq(stockDocuments.id, stockMoves.documentId))
    .where(
      and(
        inArray(stockMoves.productId, query.productIds),
        atId(stockMoves.branchId, query.branchId),
        atId(stockMoves.departmentId, query.departmentId),
        query.source ? eq(stockDocuments.source, query.source) : undefined,
        query.exceptSource ? ne(stockDocuments.source, query.exceptSource) : undefined,
        query.asOf ? lte(stockMoves.date, new Date(query.asOf)) : undefined,
      ),
    )
    .groupBy(stockMoves.productId, stockMoves.branchId, stockMoves.departmentId)
    .orderBy(
      asc(stockMoves.productId),
      sql`${stockMoves.branchId} asc nulls first`,
      sql`${stockMoves.departmentId} asc nulls first`,
    )
    .limit(STOCK_ROWS_LIMIT);

  return { data: allStockRows(data) };
};

/** What is on each shelf and in each lot now, the lots that expire first first. */
export const listStockBalances = async (client: Db, query: z.infer<typeof StockBalanceQuery>) => {
  const data = await client
    .select({
      productId: stockBalances.productId,
      branchId: stockBalances.branchId,
      departmentId: stockBalances.departmentId,
      locationId: stockBalances.locationId,
      locationName: stockLocations.name,
      lotId: stockBalances.lotId,
      lotNumber: stockLots.number,
      expiresOn: stockLots.expiresOn,
      heldAt: stockLots.heldAt,
      count: stockBalances.count,
    })
    .from(stockBalances)
    .leftJoin(stockLots, eq(stockLots.id, stockBalances.lotId))
    .leftJoin(stockLocations, eq(stockLocations.id, stockBalances.locationId))
    .where(
      and(
        query.productIds?.length ? inArray(stockBalances.productId, query.productIds) : undefined,
        atId(stockBalances.branchId, query.branchId),
        atId(stockBalances.departmentId, query.departmentId),
        atId(stockBalances.locationId, query.locationId),
        atId(stockBalances.lotId, query.lotId),
        query.withEmpty ? undefined : ne(stockBalances.count, 0),
      ),
    )
    .orderBy(
      asc(stockBalances.productId),
      sql`${stockBalances.branchId} asc nulls first`,
      sql`${stockBalances.departmentId} asc nulls first`,
      sql`${stockLots.expiresOn} asc nulls last`,
      sql`${stockLocations.name} asc nulls first`,
      sql`${stockLots.number} asc nulls last`,
    )
    .limit(STOCK_ROWS_LIMIT);

  return { data: allStockRows(data) };
};
