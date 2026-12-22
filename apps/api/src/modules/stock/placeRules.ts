import { caller, type Db, orgUnits, productInventories } from '@erxes/core-db';
import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { installedPlugin } from '~/modules/plugins/installedPlugin';
import { type Amounts, EPSILON, type Spot, spotKey, sumBy } from './spots';

// Where stock may be (decision 63): a place is a branch and a department of the organisation,
// either left out. With neither, it is the organisation's single warehouse; once stock is kept
// at branches or departments, goods come in only at a named place.

const inventory = productInventories;

/** The plugin that adjusts stock by hand when it is installed. */
const ACCOUNTING = 'accounting';

/** A row that holds or expects goods: on hand, coming or reserved. */
const holding = or(
  sql`coalesce(${inventory.remainder}, 0) <> 0`,
  sql`coalesce(${inventory.soonIn}, 0) <> 0`,
  sql`coalesce(${inventory.soonOut}, 0) <> 0`,
);

/**
 * 400 INVALID_STOCK_PLACE unless every `branchId` is a branch of the organisation and every
 * `departmentId` a department, in one query.
 */
export const checkStockPlaces = async (
  client: Db,
  places: { branchId?: string | null; departmentId?: string | null }[],
) => {
  const wanted = new Map<string, { field: 'branchId' | 'departmentId'; id: string }>();

  for (const place of places) {
    if (place.branchId)
      wanted.set(`b:${place.branchId}`, { field: 'branchId', id: place.branchId });

    if (place.departmentId) {
      wanted.set(`d:${place.departmentId}`, { field: 'departmentId', id: place.departmentId });
    }
  }

  if (!wanted.size) return;

  const kinds = new Map(
    (
      await client
        .select({ id: orgUnits.id, kind: orgUnits.kind })
        .from(orgUnits)
        .where(inArray(orgUnits.id, [...new Set([...wanted.values()].map((unit) => unit.id))]))
    ).map((row) => [row.id, row.kind]),
  );

  for (const { field, id } of wanted.values()) {
    const kind = field === 'branchId' ? 'branch' : 'department';
    const found = kinds.get(id);

    if (found === kind) continue;

    throw fail(
      'INVALID_STOCK_PLACE',
      found
        ? `${field} ${id} is a ${found}, not a ${kind}`
        : `${field} ${id} is no ${kind} of this organisation`,
      { field, id },
    );
  }
};

/**
 * 409 EMPTY_STOCK_PLACE when the document brings goods (on hand or coming) to the place with no
 * branch and no department while a named place holds or expects goods: its moves of a product
 * there (`moved`, whatever their lots) add up to more than 0, and to more than before (`diffs`).
 * Taking goods out stays open, so the stock can move to a named place, and so does giving back
 * what this same document took there, as a cancelled or lowered sale does. Checked after the
 * balances changed, so the document's own named lines count. Accounting's vouchers are exempt:
 * core's balances follow its ledger, whose older vouchers may name no place beside ones that do.
 */
export const checkEmptyPlace = async (
  client: Db,
  source: string,
  { moved, diffs }: { moved: (Spot & Amounts)[]; diffs: (Spot & Amounts)[] },
) => {
  if (source === ACCOUNTING) return;

  const now = sumBy<Spot & Amounts>(new Map(), moved, spotKey, 1);

  const adds = diffs.some((diff) => {
    if (diff.branchId !== null || diff.departmentId !== null) return false;

    const net = now.get(spotKey(diff));

    return (['count', 'soonIn'] as const).some(
      (amount) => diff[amount] > EPSILON && (net?.[amount] ?? 0) > EPSILON,
    );
  });

  if (!adds) return;

  const [named] = await client
    .select({ id: inventory.id })
    .from(inventory)
    .where(and(or(isNotNull(inventory.branchId), isNotNull(inventory.departmentId)), holding))
    .limit(1);

  if (named) {
    throw fail(
      'EMPTY_STOCK_PLACE',
      'This organisation keeps stock at branches or departments; name one',
    );
  }
};

/** 409 UNIT_HOLDS_STOCK while a place naming the unit holds or expects goods. */
export const checkUnitHoldsNoStock = async (client: Db, id: string) => {
  const [stock] = await client
    .select({ id: inventory.id })
    .from(inventory)
    .where(and(or(eq(inventory.branchId, id), eq(inventory.departmentId, id)), holding))
    .limit(1);

  if (stock) {
    throw fail('UNIT_HOLDS_STOCK', 'Stock is kept here: move it to another place first');
  }
};

/**
 * 403 STOCK_KEPT_BY_ACCOUNTING when the accounting plugin is installed and running and another
 * plugin adjusts stock by hand (`productInventories.set`, `increase`); documents still move it.
 */
export const checkManualAdjustment = async (client: Db) => {
  if (caller('plugin').plugin === ACCOUNTING) return;

  if (await installedPlugin(client, ACCOUNTING)) {
    throw fail(
      'STOCK_KEPT_BY_ACCOUNTING',
      'Accounting keeps the stock of this organisation: adjust it there',
    );
  }
};
