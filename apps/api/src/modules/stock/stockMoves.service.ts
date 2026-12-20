import type { StockDocumentInput } from '@erxes/core-contract';
import {
  caller,
  type Db,
  newId,
  productInventories,
  stockDocuments,
  stockLocations,
  stockLots,
  stockMoves,
} from '@erxes/core-db';
import { and, eq, sql } from 'drizzle-orm';
import { publishCoreEvents } from '~/modules/events/events.service';
import { addToPlaces, addToShelves, checkSerials, checkTaken, lockShelves } from './apply';
import { expiredByPlace, expiredLookup, orgDay } from './expired';
import { checkEmptyPlace, checkStockPlaces } from './placeRules';
import { checkLocations, type Line, linesOf, lotsOf, type Move, placeLines } from './placing';
import {
  type Amounts,
  checkProducts,
  placeKey,
  shelfKey,
  type Spot,
  spotKey,
  sumBy,
} from './spots';

const inventory = productInventories;

/** `core.stock.changed` for each place, with its products. */
const announceStock = (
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

/** The document's moves with their lots, in the order core takes from them. */
const movesOf = async (client: Db, documentId: string) =>
  client
    .select({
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
    })
    .from(stockMoves)
    .leftJoin(stockLots, eq(stockLots.id, stockMoves.lotId))
    .leftJoin(stockLocations, eq(stockLocations.id, stockMoves.locationId))
    .where(eq(stockMoves.documentId, documentId))
    .orderBy(
      stockMoves.productId,
      sql`${stockLots.expiresOn} asc nulls last`,
      sql`${stockLocations.name} asc nulls first`,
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

/** Takes the document's old moves out and puts `lines` in, with what each place and shelf has after. */
const moveStock = async (
  client: Db,
  doc: { id: string; source: string; date: Date; day: string; requireStock?: boolean },
  lines: Line[],
  tracking: Map<string, string>,
) => {
  const old = await client.select().from(stockMoves).where(eq(stockMoves.documentId, doc.id));

  await lockShelves(
    client,
    [...new Set([...lines, ...old].map((row) => row.productId))].toSorted(),
  );
  await client.delete(stockMoves).where(eq(stockMoves.documentId, doc.id));

  const shelvesAfter = new Map(
    (await addToShelves(client, old, -1)).map((row) => [shelfKey(row), row.count]),
  );

  const placed: Move[] = await placeLines(client, lines, await lotsOf(client, lines), doc.day);

  if (placed.length) {
    await client
      .insert(stockMoves)
      .values(placed.map((move) => ({ id: newId(), documentId: doc.id, date: doc.date, ...move })));
  }

  for (const row of await addToShelves(client, placed, 1)) {
    shelvesAfter.set(shelfKey(row), row.count);
  }

  const placeDiffs = [
    ...sumBy<Move>(sumBy<Move>(new Map(), placed, spotKey, 1), old, spotKey, -1).values(),
  ].map((diff): Spot & Amounts => ({ ...diff }));

  const data = await addToPlaces(client, placeDiffs);

  await checkEmptyPlace(client, doc.source, placeDiffs);

  if (doc.requireStock) {
    const taking = [...new Set(placeDiffs.map((diff) => diff.productId))];

    checkTaken(
      {
        diffs: placeDiffs,
        after: data,
        expired: expiredLookup(await expiredByPlace(client, taking, doc.day)),
      },
      {
        diffs: [
          ...sumBy<Move>(sumBy<Move>(new Map(), placed, shelfKey, 1), old, shelfKey, -1).values(),
        ],
        after: shelvesAfter,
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
  await checkLocations(client, lines);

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

/** `stockMoves.replace`: the calling plugin's document. */
export const replaceStockMoves = (client: Db, input: StockDocumentInput) =>
  applyDocument(client, caller('plugin').plugin, input);
