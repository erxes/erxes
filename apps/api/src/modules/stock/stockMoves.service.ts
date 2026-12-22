import type { StockDocumentInput } from '@erxes/core-contract';
import {
  caller,
  type Db,
  newId,
  productInventories,
  stockDocuments,
  stockLots,
  stockMoves,
} from '@erxes/core-db';
import { and, eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { announceStock } from './announce';
import { addToLots, addToPlaces, checkSerials, checkTaken, lockStock } from './apply';
import { notForSaleByPlace, notForSaleLookup, orgDay } from './expired';
import { checkEmptyPlace, checkStockPlaces } from './placeRules';
import { type Line, linesOf, lotsOf, type Move, placeLines } from './placing';
import { type Amounts, checkProducts, lotKey, type Spot, spotKey, sumBy } from './spots';

const inventory = productInventories;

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

/** The document's moves with their lots, in the order core takes from them. */
const movesOf = async (client: Db, documentId: string) =>
  client
    .select({
      productId: stockMoves.productId,
      branchId: stockMoves.branchId,
      departmentId: stockMoves.departmentId,
      lotId: stockMoves.lotId,
      lotNumber: stockLots.number,
      expiresOn: stockLots.expiresOn,
      count: stockMoves.count,
      soonIn: stockMoves.soonIn,
      soonOut: stockMoves.soonOut,
      date: stockMoves.date,
    })
    .from(stockMoves)
    .leftJoin(stockLots, eq(stockLots.id, stockMoves.lotId))
    .where(eq(stockMoves.documentId, documentId))
    .orderBy(
      stockMoves.productId,
      sql`${stockLots.expiresOn} asc nulls last`,
      stockLots.number,
      stockMoves.id,
    );

/** The balances of the document's current moves. */
const documentBalances = async (client: Db, documentId: string) => {
  const rows = await client
    .selectDistinct({ balance: inventory })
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

/** Takes the document's old moves out and puts `lines` in, with what each place and lot has after. */
const moveStock = async (
  client: Db,
  doc: { id: string; source: string; date: Date; day: string; requireStock?: boolean },
  lines: Line[],
  tracking: Map<string, string>,
) => {
  const old = await client.select().from(stockMoves).where(eq(stockMoves.documentId, doc.id));

  await lockStock(
    client,
    [...lines, ...old].map((row) => row.productId),
  );
  await client.delete(stockMoves).where(eq(stockMoves.documentId, doc.id));

  const lotsAfter = new Map(
    (await addToLots(client, old, -1)).map((row) => [lotKey(row), row.count]),
  );

  const placed: Move[] = await placeLines(client, lines, await lotsOf(client, lines), {
    day: doc.day,
    old,
  });

  if (placed.length) {
    await client
      .insert(stockMoves)
      .values(placed.map((move) => ({ id: newId(), documentId: doc.id, date: doc.date, ...move })));
  }

  for (const row of await addToLots(client, placed, 1)) {
    lotsAfter.set(lotKey(row), row.count);
  }

  const placeDiffs = [
    ...sumBy<Move>(sumBy<Move>(new Map(), placed, spotKey, 1), old, spotKey, -1).values(),
  ].map((diff): Spot & Amounts => ({ ...diff }));

  const data = await addToPlaces(client, placeDiffs);

  await checkEmptyPlace(client, doc.source, { moved: placed, diffs: placeDiffs });

  if (doc.requireStock) {
    const taking = [...new Set(placeDiffs.map((diff) => diff.productId))];

    checkTaken(
      {
        diffs: placeDiffs,
        after: data,
        notForSale: notForSaleLookup(await notForSaleByPlace(client, taking, doc.day)),
      },
      {
        diffs: [
          ...sumBy<Move>(sumBy<Move>(new Map(), placed, lotKey, 1), old, lotKey, -1).values(),
        ],
        after: lotsAfter,
      },
    );
  }

  const serial = new Set([...tracking].flatMap(([id, kind]) => (kind === 'serial' ? id : [])));

  await checkSerials(client, placed, serial);

  return { data, diffs: placeDiffs };
};

/**
 * Replaces what `source`'s document moves: the old moves out of the balances, the new ones in,
 * in the caller's transaction. With `requireStock`, taking more than is available refuses the
 * whole document.
 */
export const applyDocument = async (client: Db, source: string, input: StockDocumentInput) => {
  const lines = linesOf(input.lines);

  const tracking = lines.length
    ? await checkProducts(client, [...new Set(lines.map((line) => line.productId))])
    : new Map<string, string>();

  await checkStockPlaces(client, lines);

  const doc = await claimDocument(client, source, input);

  if (doc.result !== 'applied') {
    return {
      result: doc.result,
      data: doc.id ? await documentBalances(client, doc.id) : [],
      moves: doc.id ? await movesOf(client, doc.id) : [],
    };
  }

  const date = input.date ? new Date(input.date) : new Date();

  const { data, diffs } = await moveStock(
    client,
    {
      id: doc.id,
      source,
      date,
      day: await orgDay(client, date),
      requireStock: input.requireStock,
    },
    lines,
    tracking,
  );

  await announceStock(client, diffs, { source, docType: input.docType, docId: input.docId });

  return { result: 'applied' as const, data, moves: await movesOf(client, doc.id) };
};

/**
 * 400 SERIAL_NUMBER_REQUIRED when a serial-tracked product comes in without its number or in
 * part of a unit. Hand adjustments (`productInventories.set`, `increase`) name no lots at all.
 */
const checkSerialLines = (lines: Line[], tracking: Map<string, string>) => {
  const wrong = lines.find(
    (line) =>
      tracking.get(line.productId) === 'serial' &&
      (!Number.isInteger(line.count) || (line.count > 0 && !line.lotNumber)),
  );

  if (wrong) {
    throw fail(
      'SERIAL_NUMBER_REQUIRED',
      'Each unit of this product comes in whole, with its serial number',
      { productId: wrong.productId },
    );
  }
};

/** `stockMoves.replace`: the calling plugin's document. */
export const replaceStockMoves = async (client: Db, input: StockDocumentInput) => {
  const lines = linesOf(input.lines);

  if (lines.length) {
    checkSerialLines(
      lines,
      await checkProducts(client, [...new Set(lines.map((l) => l.productId))]),
    );
  }

  return applyDocument(client, caller('plugin').plugin, input);
};
