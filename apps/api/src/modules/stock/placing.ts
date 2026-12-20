import type { StockMoveLine } from '@erxes/core-contract';
import { type Db, newId, stockBalances, stockLocations, stockLots } from '@erxes/core-db';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { type Amounts, exact, moves, placeKey, type Shelf, shelfKey, sumBy } from './spots';

// A document's lines become its moves here: each lot named gets its row, and a line that
// takes goods without naming its shelf or lot is split over what the place holds, the lots
// that expire first first (expired and held ones skipped), then the stock nobody gave a lot.

/** A line as sent, its place and shelf null for none. */
export interface Line extends Amounts {
  productId: string;
  branchId: string | null;
  departmentId: string | null;
  locationId: string | null;
  lotNumber: string | null;
  expiresOn: string | null;
  madeOn: string | null;
}

/** A move as stored: one shelf and one lot. */
export type Move = Shelf & Amounts;

/** A lot a move names, as its label prints it. */
export interface LotLabel {
  number: string;
  expiresOn: string | null;
}

const lineKey = (
  line: Pick<Line, 'productId' | 'branchId' | 'departmentId' | 'locationId' | 'lotNumber'>,
) =>
  JSON.stringify([
    line.productId,
    line.branchId,
    line.departmentId,
    line.locationId,
    line.lotNumber,
  ]);

/** The lines summed by product, place, shelf and lot; those that move nothing left out. */
export const linesOf = (lines: StockMoveLine[]): Line[] => {
  const rows = lines.map((line) => ({
    productId: line.productId,
    branchId: line.branchId ?? null,
    departmentId: line.departmentId ?? null,
    locationId: line.locationId ?? null,
    lotNumber: line.lotNumber ?? null,
    expiresOn: line.expiresOn ?? null,
    madeOn: line.madeOn ?? null,
    count: line.count,
    cost: line.cost,
    soonIn: line.soonIn,
    soonOut: line.soonOut,
  }));

  return [...sumBy(new Map(), rows, lineKey, 1).values()].filter(moves);
};

/**
 * 400 INVALID_REFERENCE when a line names a shelf that is not in its place, or brings goods to
 * an archived one; goods may still leave an archived shelf.
 */
export const checkLocations = async (client: Db, lines: Line[]) => {
  const ids = [...new Set(lines.flatMap((line) => line.locationId ?? []))];

  if (!ids.length) return;

  const found = new Map(
    (
      await client
        .select({
          id: stockLocations.id,
          branchId: stockLocations.branchId,
          departmentId: stockLocations.departmentId,
          archivedAt: stockLocations.archivedAt,
        })
        .from(stockLocations)
        .where(inArray(stockLocations.id, ids))
    ).map((row) => [row.id, row]),
  );

  for (const line of lines) {
    const shelf = line.locationId ? found.get(line.locationId) : undefined;

    if (!line.locationId) continue;

    if (!shelf || placeKey(shelf) !== placeKey(line)) {
      throw fail('INVALID_REFERENCE', 'The shelf is not in that place', { field: 'locationId' });
    }

    if (shelf.archivedAt && line.count > 0) {
      throw fail('INVALID_REFERENCE', 'The shelf is archived', { field: 'locationId' });
    }
  }
};

/**
 * The lots the lines name, made the first time with the dates given. A lot's dates are set once:
 * a later line fills one left empty but never changes one, which a member corrects on the lot.
 */
export const lotsOf = async (client: Db, lines: Line[]) => {
  const named = new Map<string, Line>();

  for (const line of lines) {
    if (!line.lotNumber) continue;

    const key = JSON.stringify([line.productId, line.lotNumber]);
    const seen = named.get(key);

    named.set(key, {
      ...line,
      expiresOn: line.expiresOn ?? seen?.expiresOn ?? null,
      madeOn: line.madeOn ?? seen?.madeOn ?? null,
    });
  }

  if (!named.size) return new Map<string, { id: string } & LotLabel>();

  const rows = await client
    .insert(stockLots)
    .values(
      [...named.values()].map((line) => ({
        id: newId(),
        productId: line.productId,
        number: line.lotNumber ?? '',
        expiresOn: line.expiresOn,
        madeOn: line.madeOn,
      })),
    )
    .onConflictDoUpdate({
      target: [stockLots.orgId, stockLots.productId, stockLots.number],
      set: {
        expiresOn: sql`coalesce(${stockLots.expiresOn}, excluded.expires_on)`,
        madeOn: sql`coalesce(${stockLots.madeOn}, excluded.made_on)`,
        updatedAt: sql`now()`,
      },
    })
    .returning({
      id: stockLots.id,
      productId: stockLots.productId,
      number: stockLots.number,
      expiresOn: stockLots.expiresOn,
    });

  return new Map(rows.map((row) => [JSON.stringify([row.productId, row.number]), row]));
};

/** What the place holds on each shelf and in each lot, with the lot's expiry and hold, to pick from. */
interface Holding extends Shelf {
  count: number;
  expiresOn: string | null;
  held: boolean;
  lotNumber: string | null;
  locationName: string | null;
}

const holdingsOf = async (client: Db, productIds: string[]): Promise<Holding[]> => {
  if (!productIds.length) return [];

  return client
    .select({
      productId: stockBalances.productId,
      branchId: stockBalances.branchId,
      departmentId: stockBalances.departmentId,
      locationId: stockBalances.locationId,
      lotId: stockBalances.lotId,
      count: stockBalances.count,
      expiresOn: stockLots.expiresOn,
      held: sql<boolean>`${stockLots.heldAt} is not null`,
      lotNumber: stockLots.number,
      locationName: stockLocations.name,
    })
    .from(stockBalances)
    .leftJoin(stockLots, eq(stockLots.id, stockBalances.lotId))
    .leftJoin(stockLocations, eq(stockLocations.id, stockBalances.locationId))
    .where(and(inArray(stockBalances.productId, productIds), gt(stockBalances.count, 0)));
};

/** Lots first, the soonest expiry first; then the place's own stock before its shelves. */
const pickOrder = (holding: Holding) =>
  [
    holding.lotId ? 0 : 1,
    holding.expiresOn ?? '9999-12-31',
    holding.locationId ? 1 : 0,
    holding.locationName ?? '',
    holding.lotNumber ?? '',
  ].join('|');

/** A line's share of its amounts for `count` of it. */
const share = (line: Line, count: number): Amounts => ({
  count,
  cost: count === line.count ? line.cost : (line.cost * count) / line.count,
  soonIn: 0,
  soonOut: 0,
});

const shelfOf = (row: Shelf): Shelf => ({
  productId: row.productId,
  branchId: row.branchId,
  departmentId: row.departmentId,
  locationId: row.locationId,
  lotId: row.lotId,
});

/** What the document's earlier version took from each shelf and lot, to take from again first. */
const takenBefore = (old: Move[]) => {
  const before = new Map<string, number>();

  for (const move of old) {
    if (move.count < 0)
      before.set(shelfKey(move), exact((before.get(shelfKey(move)) ?? 0) - move.count));
  }

  return before;
};

/**
 * The lines as moves: a line that takes goods without naming its shelf or lot takes what the
 * place holds, as `pickOrder` lists it; what is left of it (or a line that names both, or brings
 * goods in) moves where it says, with its reservations. An edited document takes again from the
 * shelves and lots its earlier version took (`old`), so an unchanged line keeps its lots even
 * when a lot that expires sooner came in since, or its own lot expired.
 */
export const placeLines = async (
  client: Db,
  lines: Line[],
  lots: Map<string, { id: string }>,
  context: { day: string; old: Move[] },
): Promise<Move[]> => {
  const lotOf = (line: Line) =>
    line.lotNumber
      ? (lots.get(JSON.stringify([line.productId, line.lotNumber]))?.id ?? null)
      : null;

  const picking = lines.filter((line) => line.count < 0 && !(line.locationId && line.lotNumber));
  const before = takenBefore(context.old);

  const holdings = (
    await holdingsOf(client, [...new Set(picking.map((l) => l.productId))])
  ).toSorted((a, b) => pickOrder(a).localeCompare(pickOrder(b)));

  const taken = new Map<string, number>();

  /** Takes from the holdings `line` may take from, up to `cap` of each; answers what is left. */
  const takeFrom = (
    line: Line,
    lotId: string | null,
    placed: Move[],
    start: number,
    cap: (holding: Holding) => number,
  ) => {
    let left = start;

    for (const holding of holdings) {
      if (left >= 0) break;

      const fits =
        holding.productId === line.productId &&
        placeKey(holding) === placeKey(line) &&
        (!line.locationId || holding.locationId === line.locationId) &&
        (!lotId || holding.lotId === lotId);

      const used = taken.get(shelfKey(holding)) ?? 0;
      const free = exact(Math.min(holding.count, cap(holding)) - used);

      if (!fits || free <= 0) continue;

      const part = Math.max(left, -free);

      taken.set(shelfKey(holding), exact(used - part));
      left = exact(left - part);
      placed.push({ ...shelfOf(holding), ...share(line, part) });
    }

    return left;
  };

  return lines.flatMap((line) => {
    const lotId = lotOf(line);
    const own = shelfOf({ ...line, lotId });
    const placed: Move[] = [];
    let left = line.count;

    if (picking.includes(line)) {
      left = takeFrom(line, lotId, placed, left, (holding) => before.get(shelfKey(holding)) ?? 0);
      // A lot on hold or past its last day of sale is never picked; a line that names it takes
      // from it (a write-off, a return to the supplier).
      left = takeFrom(line, lotId, placed, left, (holding) =>
        lotId || (!holding.held && (!holding.expiresOn || holding.expiresOn >= context.day))
          ? Infinity
          : 0,
      );
    }

    const rest = { ...own, ...share(line, left), soonIn: line.soonIn, soonOut: line.soonOut };

    return moves(rest) ? [...placed, rest] : placed;
  });
};
