import type { StockLotQuery } from '@erxes/core-contract';
import { type Db, stockBalances, stockLots } from '@erxes/core-db';
import { and, eq, gt, ilike, isNotNull, lte, ne, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { notFound } from '~/http/errors';
import { keysetPage } from '~/lib/keyset';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { announceStock } from './announce';

// The lots and serial numbers moves make.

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
