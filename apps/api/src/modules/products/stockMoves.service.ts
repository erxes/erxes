import {
  type CursorQuery,
  NO_PLACE,
  type StockDocumentInput,
  type StockMoveLine,
} from '@erxes/core-contract';
import {
  caller,
  type Db,
  newId,
  productInventories,
  stockDocuments,
  stockMoves,
} from '@erxes/core-db';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { fail } from '~/http/errors';
import { keysetPage } from '~/lib/keyset';
import { publishCoreEvents } from '~/modules/events/events.service';
import { checkProducts, PLACE_TARGET } from './productInventories.service';

const inventory = productInventories;

/** The amounts a move or a balance carries. */
interface Amounts {
  count: number;
  cost: number;
  soonIn: number;
  soonOut: number;
}

/** A product in a place, null for no branch or no department. */
interface Spot {
  productId: string;
  branchId: string | null;
  departmentId: string | null;
}

type SpotAmounts = Spot & Amounts;

const spotKey = (spot: Spot) => JSON.stringify([spot.productId, spot.branchId, spot.departmentId]);

const placeKey = (spot: Spot) => JSON.stringify([spot.branchId, spot.departmentId]);

const zero = (): Amounts => ({ count: 0, cost: 0, soonIn: 0, soonOut: 0 });

/** Sums the lines by product and place, each amount times `sign`. */
const addInto = (
  sums: Map<string, SpotAmounts>,
  lines: (Spot & Partial<Amounts>)[],
  sign: 1 | -1,
) => {
  for (const line of lines) {
    const key = spotKey(line);

    const sum = sums.get(key) ?? {
      productId: line.productId,
      branchId: line.branchId,
      departmentId: line.departmentId,
      ...zero(),
    };

    sums.set(key, {
      ...sum,
      count: sum.count + sign * (line.count ?? 0),
      cost: sum.cost + sign * (line.cost ?? 0),
      soonIn: sum.soonIn + sign * (line.soonIn ?? 0),
      soonOut: sum.soonOut + sign * (line.soonOut ?? 0),
    });
  }

  return sums;
};

const moves = (lines: StockMoveLine[]) =>
  [
    ...addInto(
      new Map(),
      lines.map((line) => ({
        ...line,
        branchId: line.branchId ?? null,
        departmentId: line.departmentId ?? null,
      })),
      1,
    ).values(),
  ].filter((line) => line.count || line.cost || line.soonIn || line.soonOut);

/** The stored amount, 0 when unset, plus the one being inserted. */
const added = (column: PgColumn, name: string) =>
  sql`coalesce(${column}, 0) + excluded.${sql.raw(name)}`;

/**
 * Adds each difference to its balance in one statement, in a fixed order so two documents
 * touching the same balances lock them alike; answers the balances.
 */
const addToBalances = async (client: Db, diffs: SpotAmounts[]) => {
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

/** `core.stock.changed` for each place, with its products. */
export const announceStock = (
  client: Db,
  spots: Spot[],
  doc: { source: string; docType?: string; docId?: string },
) => {
  const places = new Map<string, Spot & { productIds: string[] }>();

  for (const spot of spots) {
    const place = places.get(placeKey(spot)) ?? { ...spot, productIds: [] };

    if (!place.productIds.includes(spot.productId)) place.productIds.push(spot.productId);
    places.set(placeKey(spot), place);
  }

  return publishCoreEvents(
    client,
    [...places.values()].map((place) => ({
      type: 'core.stock.changed' as const,
      payload: {
        productIds: place.productIds,
        branchId: place.branchId,
        departmentId: place.departmentId,
        source: doc.source,
        docType: doc.docType ?? null,
        docId: doc.docId ?? null,
      },
    })),
  );
};

/** The document's row at this version, or why there is none: it had this version, or a newer one. */
const claimDocument = async (client: Db, source: string, input: StockDocumentInput) => {
  const [claimed] = await client
    .insert(stockDocuments)
    .values({
      id: newId(),
      source,
      docType: input.docType,
      docId: input.docId,
      version: input.version,
    })
    .onConflictDoUpdate({
      target: [
        stockDocuments.orgId,
        stockDocuments.source,
        stockDocuments.docType,
        stockDocuments.docId,
      ],
      set: { version: sql`excluded.version`, updatedAt: sql`now()` },
      setWhere: sql`${stockDocuments.version} < excluded.version`,
    })
    .returning({ id: stockDocuments.id });

  if (claimed) return { id: claimed.id, result: 'applied' as const };

  const [kept] = await client
    .select({ id: stockDocuments.id, version: stockDocuments.version })
    .from(stockDocuments)
    .where(
      and(
        eq(stockDocuments.source, source),
        eq(stockDocuments.docType, input.docType),
        eq(stockDocuments.docId, input.docId),
      ),
    );

  return {
    id: kept?.id,
    result: kept?.version === input.version ? ('unchanged' as const) : ('stale' as const),
  };
};

/**
 * Replaces what the calling plugin's document moves: the old moves out of the balances, the
 * new ones in, in the request's transaction. With `requireStock`, a balance it takes from that
 * ends below 0 refuses the whole document.
 */
export const replaceStockMoves = async (client: Db, input: StockDocumentInput) => {
  const { plugin: source } = caller('plugin');
  const lines = moves(input.lines);

  if (lines.length) await checkProducts(client, [...new Set(lines.map((line) => line.productId))]);

  const doc = await claimDocument(client, source, input);

  if (doc.result !== 'applied') {
    return { result: doc.result, data: await documentBalances(client, doc.id) };
  }

  const old = await client.delete(stockMoves).where(eq(stockMoves.documentId, doc.id)).returning();

  const date = input.date ? new Date(input.date) : new Date();

  if (lines.length) {
    await client
      .insert(stockMoves)
      .values(lines.map((line) => ({ id: newId(), documentId: doc.id, date, ...line })));
  }

  const diffs = [...addInto(addInto(new Map(), lines, 1), old, -1).values()];
  const data = await addToBalances(client, diffs);

  if (input.requireStock) {
    const taken = new Set(diffs.filter((diff) => diff.count < 0).map(spotKey));
    const short = data.find((row) => taken.has(spotKey(row)) && (row.remainder ?? 0) < 0);

    if (short) {
      throw fail('INSUFFICIENT_STOCK', 'Not enough in stock', {
        productId: short.productId,
        branchId: short.branchId,
        departmentId: short.departmentId,
        remainder:
          (short.remainder ?? 0) - (diffs.find((d) => spotKey(d) === spotKey(short))?.count ?? 0),
      });
    }
  }

  await announceStock(client, diffs, { source, docType: input.docType, docId: input.docId });

  return { result: 'applied' as const, data };
};

/** The balances of the document's current moves. */
const documentBalances = async (client: Db, documentId: string | undefined) => {
  if (!documentId) return [];

  const rows = await client
    .select({ balance: inventory })
    .from(stockMoves)
    .innerJoin(
      inventory,
      and(
        eq(inventory.productId, stockMoves.productId),
        sql`${inventory.branchId} is not distinct from ${stockMoves.branchId}`,
        sql`${inventory.departmentId} is not distinct from ${stockMoves.departmentId}`,
      ),
    )
    .where(eq(stockMoves.documentId, documentId));

  return rows.map((row) => row.balance);
};

/** The column is the id, or null for `_`. */
const atId = (column: PgColumn, id: string | undefined) =>
  id === undefined ? undefined : id === NO_PLACE ? isNull(column) : eq(column, id);

/** Moves with their document's fields, so filters and paging read one row. */
const movesWithDocuments = (client: Db) =>
  client
    .select({
      id: stockMoves.id,
      productId: stockMoves.productId,
      branchId: stockMoves.branchId,
      departmentId: stockMoves.departmentId,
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
    .as('moves');

/** Stock moves, newest first, by product, place, plugin or document. */
export const listStockMoves = (
  client: Db,
  query: CursorQuery & {
    productId?: string;
    branchId?: string;
    departmentId?: string;
    source?: string;
    docType?: string;
    docId?: string;
  },
) => {
  const rows = movesWithDocuments(client);

  const filters = and(
    query.productId ? eq(rows.productId, query.productId) : undefined,
    atId(rows.branchId, query.branchId),
    atId(rows.departmentId, query.departmentId),
    query.source ? eq(rows.source, query.source) : undefined,
    query.docType ? eq(rows.docType, query.docType) : undefined,
    query.docId ? eq(rows.docId, query.docId) : undefined,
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
