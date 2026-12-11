// A small lots model, the yardstick for expiry without lots. Each earn is a lot with its expiry,
// a gift a lot without one. Spends and points taken by hand use the soonest-expiring lots
// first (lots without expiry last); what no lot has is debt, which the next points in pay
// first. A reversed spend gives back what it took, the last taken first. A reversed earn takes
// its own lot's points, and the points it gave to spends and debts come from the other lots
// instead (or are owed), never what of it expired. A daily run expires what lots past their date
// still hold.

interface Lot {
  entryId: string | null;
  expiresAt: number | null;
  left: number;
  seq: number;
  /** What reversals may still take back: the points less what was reversed and expired. */
  open: number;
}

/** Points taken from a lot. */
interface Taken {
  lot: Lot;
  points: number;
}

/** Points owed: `owed` still, and what lots paid of it so far. */
interface Debt {
  owed: number;
  paid: Taken[];
}

/** Where a spend's points came from. */
type Holding = Taken | { debt: Debt };

export interface Lots {
  lots: Lot[];
  debts: Debt[];
  expired: number;
  spends: Map<string, Holding[]>;
}

export const newLots = (): Lots => ({ lots: [], debts: [], expired: 0, spends: new Map() });

/** Points on lots less what is owed: what the balance is. */
export const lotsBalance = (model: Lots) =>
  model.lots.reduce((sum, lot) => sum + lot.left, 0) -
  model.debts.reduce((sum, debt) => sum + debt.owed, 0);

const soonestFirst = (a: Lot, b: Lot) =>
  (a.expiresAt ?? Number.POSITIVE_INFINITY) - (b.expiresAt ?? Number.POSITIVE_INFINITY) ||
  a.seq - b.seq;

/** Takes up to `points` from the soonest-expiring lots; `short` is what none of them had. */
const takeLots = (model: Lots, points: number) => {
  const taken: Taken[] = [];
  let wanted = points;

  for (const lot of model.lots.filter((candidate) => candidate.left > 0).toSorted(soonestFirst)) {
    if (wanted === 0) break;

    const got = Math.min(lot.left, wanted);

    lot.left -= got;
    wanted -= got;
    taken.push({ lot, points: got });
  }

  return { taken, short: wanted };
};

/** Takes `points`, owing what no lot has. */
const take = (model: Lots, points: number): Holding[] => {
  const { taken, short } = takeLots(model, points);

  if (short === 0) return taken;

  const debt: Debt = { owed: short, paid: [] };

  model.debts.push(debt);

  return [...taken, { debt }];
};

/** Lots with points pay what is owed, oldest debt first, soonest-expiring points first. */
const payDebts = (model: Lots) => {
  for (const debt of model.debts) {
    if (debt.owed > 0) {
      const { taken, short } = takeLots(model, debt.owed);

      debt.paid.push(...taken);
      debt.owed = short;
    }
  }
};

/** A new lot: an earn with its expiry, or a gift without one. It pays debts first. */
export const addLot = (
  model: Lots,
  lot: { entryId: string | null; points: number; expiresAt: number | null },
) => {
  model.lots.push({
    entryId: lot.entryId,
    expiresAt: lot.expiresAt,
    left: lot.points,
    seq: model.lots.length,
    open: lot.points,
  });
  payDebts(model);
};

/** A spend (kept, to be reversed) or points taken by hand. */
export const spendLots = (model: Lots, points: number, entryId?: string) => {
  const holdings = take(model, points);

  if (entryId) model.spends.set(entryId, holdings);
};

/** Gives `points` back from one holding; answers what is still to give back. */
const giveBack = (holding: Holding, points: number) => {
  let left = points;

  if ('lot' in holding) {
    const back = Math.min(holding.points, left);

    holding.points -= back;
    holding.lot.left += back;

    return left - back;
  }

  for (const paid of holding.debt.paid.toReversed()) {
    const back = Math.min(paid.points, left);

    paid.points -= back;
    paid.lot.left += back;
    left -= back;
  }

  const forgiven = Math.min(holding.debt.owed, left);

  holding.debt.owed -= forgiven;

  return left - forgiven;
};

/** Gives back `points` of a spend, the last taken first; they pay what is owed first. */
export const returnSpend = (model: Lots, entryId: string, points: number) => {
  let left = points;

  for (const holding of (model.spends.get(entryId) ?? []).toReversed()) {
    left = giveBack(holding, left);
  }

  payDebts(model);
};

/**
 * Takes back up to `points` of an earn, never what of it expired, and answers what it took: what
 * its lot still has first; then the points the lot gave spends and debts come from the other
 * lots, and those taken by hand too.
 */
export const reverseEarn = (model: Lots, entryId: string, points: number) => {
  const lot = model.lots.find((candidate) => candidate.entryId === entryId);

  if (!lot) return 0;

  const wanted = Math.min(points, lot.open);
  const own = Math.min(lot.left, wanted);
  let excess = wanted - own;

  lot.open -= wanted;
  lot.left -= own;

  for (const holdings of model.spends.values()) {
    const instead: Holding[] = [];

    for (const holding of holdings) {
      if ('lot' in holding && holding.lot === lot && excess > 0) {
        const moved = Math.min(holding.points, excess);

        holding.points -= moved;
        excess -= moved;
        instead.push(...take(model, moved));
      }
    }

    holdings.push(...instead);
  }

  for (const debt of model.debts) {
    const instead: Taken[] = [];

    for (const paid of debt.paid) {
      if (paid.lot === lot && excess > 0) {
        const moved = Math.min(paid.points, excess);
        const { taken, short } = takeLots(model, moved);

        paid.points -= moved;
        excess -= moved;
        instead.push(...taken);
        debt.owed += short;
      }
    }

    debt.paid.push(...instead);
  }

  if (excess > 0) take(model, excess);

  return wanted;
};

/** The daily run: what lots past their date hold expires. */
export const expireLots = (model: Lots, now: number) => {
  for (const lot of model.lots) {
    if (lot.expiresAt !== null && lot.expiresAt <= now && lot.left > 0) {
      model.expired += lot.left;
      lot.open -= lot.left;
      lot.left = 0;
    }
  }
};
