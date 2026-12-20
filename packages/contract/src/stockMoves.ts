import { stockDocuments, stockLots, stockMoves } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { CursorQuery, cursorPageOf, Id, IdList, isoDate, QueryBoolean } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import { ProductInventory, STOCK_ROWS_MAX } from './productInventories';

/** A document's moves at most, as accounting's postings take 2000 lines. */
const LINES_MAX = 2000;

/** A lot's number as the label prints it, or a unit's serial number. */
const LotNumber = z.string().trim().min(1).max(100);

/**
 * One product's move in one place; an amount left out is 0. A `lot` or `serial` product names
 * its lot coming in; going out, core takes the lots that expire first (skipping expired and held
 * ones) unless the line names one. A line without a shelf takes from the place's shelves too.
 */
export const StockMoveLine = z.object({
  productId: Id,
  branchId: Id.optional(),
  departmentId: Id.optional(),
  /** A shelf of the place (`stockLocations`). */
  locationId: Id.optional(),
  /** The lot or serial number; core makes the lot the first time it comes in. */
  lotNumber: LotNumber.optional(),
  /** The lot's last day of sale and the day it was made, kept on the lot when given. */
  expiresOn: z.iso.date().optional(),
  madeOn: z.iso.date().optional(),
  /** In above 0, out below. */
  count: z.number().optional(),
  cost: z.number().optional(),
  soonIn: z.number().optional(),
  soonOut: z.number().optional(),
});

export type StockMoveLine = z.infer<typeof StockMoveLine>;

/**
 * A document's stock as the plugin sees it now: every line, every time, never a change. Core
 * replaces what the document moved before, so an edit or a cancel (no lines) corrects itself.
 */
export const StockDocumentInput = z.object({
  docType: z.string().trim().min(1).max(60),
  docId: Id,
  /** Only grows: the record's revision or a counter. An older one is skipped. */
  version: z.int().min(0),
  /** When the goods moved; none is now. */
  date: z.iso.datetime({ offset: true }).optional(),
  /**
   * Refuse the document (409 INSUFFICIENT_STOCK, nothing written) when it takes more than is
   * available: on hand less what other documents reserved (`soonOut`) and what is in expired or
   * held lots, in the place, and on hand in each shelf and lot it takes from. Expiry goes by the
   * organisation's day at the document's `date`. A till selling the last one twice sells it once; an order that
   * turns its own reservation into a sale always may.
   */
  requireStock: z.boolean().optional(),
  lines: z.array(StockMoveLine).max(LINES_MAX),
});

export type StockDocumentInput = z.infer<typeof StockDocumentInput>;

/**
 * `applied` wrote the lines; `unchanged` had this version already (a retry); `stale` had a
 * newer one, so nothing changed.
 */
export const STOCK_REPLACE_RESULTS = ['applied', 'unchanged', 'stale'] as const;

const MoveRow = createSelectSchema(stockMoves, { date: isoDate, createdAt: isoDate }).pick({
  productId: true,
  branchId: true,
  departmentId: true,
  locationId: true,
  lotId: true,
  count: true,
  cost: true,
  soonIn: true,
  soonOut: true,
  date: true,
});

/** The lot a move names, as the label prints it; null for none. */
const LotFields = z.object({
  lotNumber: LotNumber.nullable(),
  expiresOn: z.iso.date().nullable(),
});

/** A move as core stored it: a line split by shelf and lot where core picked them. */
export const StockPlacedMove = MoveRow.extend(LotFields.shape);

export type StockPlacedMove = z.infer<typeof StockPlacedMove>;

export const StockReplaceResult = z.object({
  result: z.enum(STOCK_REPLACE_RESULTS),
  /** The balances of the places and products the document moves now or moved before. */
  data: z.array(ProductInventory).max(LINES_MAX * 2),
  /** The document's moves now, with the shelves and lots core picked (for a receipt). */
  moves: z.array(StockPlacedMove).max(LINES_MAX * 10),
});

/** A move, with the document that made it. */
export const StockMove = StockPlacedMove.extend({
  id: Id,
  createdAt: isoDate(),
  ...createSelectSchema(stockDocuments).pick({
    source: true,
    docType: true,
    docId: true,
    version: true,
  }).shape,
});

export type StockMove = z.infer<typeof StockMove>;

/** A date and time with its offset: moves up to then (`asOf`). */
const AsOf = z.iso.datetime({ offset: true });

export const StockMoveQuery = CursorQuery.extend({
  productId: Id.optional(),
  /** `_` for none. */
  branchId: Id.optional(),
  departmentId: Id.optional(),
  locationId: Id.optional(),
  lotId: Id.optional(),
  source: z.string().max(64).optional(),
  docType: z.string().max(60).optional(),
  docId: Id.optional(),
  /** Moves dated up to then. */
  asOf: AsOf.optional(),
});

/** The sums of moves by product and place: a balance as of a day, or one plugin's share of it. */
export const StockTotal = createSelectSchema(stockMoves).pick({
  productId: true,
  branchId: true,
  departmentId: true,
  count: true,
  cost: true,
  soonIn: true,
  soonOut: true,
});

export type StockTotal = z.infer<typeof StockTotal>;

export const StockTotalQuery = z.object({
  productIds: IdList,
  /** `_` for none; left out sums every place. */
  branchId: Id.optional(),
  departmentId: Id.optional(),
  /** Only this plugin's documents (`accounting`), or every plugin's but its (`exceptSource`). */
  source: z.string().max(64).optional(),
  exceptSource: z.string().max(64).optional(),
  /** Moves dated up to then; left out is every move. */
  asOf: AsOf.optional(),
});

/** How many of a product are on one shelf and in one lot of a place, now; the lot's expiry and hold. */
export const StockBalance = createSelectSchema(stockLots, {
  expiresOn: () => z.iso.date().nullable(),
  heldAt: isoDate,
})
  .pick({ expiresOn: true, heldAt: true })
  .extend({
    productId: Id,
    branchId: Id.nullable(),
    departmentId: Id.nullable(),
    locationId: Id.nullable(),
    locationName: z.string().nullable(),
    lotId: Id.nullable(),
    lotNumber: LotNumber.nullable(),
    count: z.number(),
  });

export type StockBalance = z.infer<typeof StockBalance>;

export const StockBalanceQuery = z.object({
  productIds: IdList.optional(),
  /** `_` for none. */
  branchId: Id.optional(),
  departmentId: Id.optional(),
  locationId: Id.optional(),
  lotId: Id.optional(),
  /** Rows at 0 too (a lot sold out); left out shows what is there or owed. */
  withEmpty: QueryBoolean.optional(),
});

const base = oc.errors({ ...COMMON_ERRORS, INVALID_PRODUCT: ERRORS.INVALID_PRODUCT });

/**
 * Stock moves: every plugin that moves goods (eCommerce, PMS, accounting) sends its documents'
 * moves here, and `core_product_inventories` holds the balance everyone reads. Plugins write with
 * `inventories:write`; members and plugins with `products:read` read.
 */
export const stockMovesContract = {
  replace: base
    .errors({
      INSUFFICIENT_STOCK: ERRORS.INSUFFICIENT_STOCK,
      SERIAL_IN_STOCK: ERRORS.SERIAL_IN_STOCK,
      SERIAL_NUMBER_REQUIRED: ERRORS.SERIAL_NUMBER_REQUIRED,
      INVALID_REFERENCE: ERRORS.INVALID_REFERENCE,
      INVALID_STOCK_PLACE: ERRORS.INVALID_STOCK_PLACE,
      EMPTY_STOCK_PLACE: ERRORS.EMPTY_STOCK_PLACE,
    })
    .route({
      method: 'POST',
      path: '/stock-moves/replace',
      summary: "Replace a document's stock moves",
      description:
        "Replace what one of the calling plugin's documents moves, by `docType` and `docId`: the balances change by the difference, in one transaction. A version older than the last is skipped (`stale`), the same one again is `unchanged`; no lines cancels the document. The answer has the moves as stored, with the shelves and lots core picked. 400 INVALID_PRODUCT, 400 INVALID_REFERENCE (a shelf of another place), 400 INVALID_STOCK_PLACE (a `branchId` that is not a branch of the organisation, or a `departmentId` not a department), 409 EMPTY_STOCK_PLACE (goods coming in with no branch and no department while branches or departments hold stock), 409 INSUFFICIENT_STOCK with `requireStock`, 409 SERIAL_IN_STOCK",
    })
    .input(StockDocumentInput)
    .output(StockReplaceResult),
  list: base
    .route({
      method: 'GET',
      path: '/stock-moves',
      summary: 'List stock moves',
      description:
        'Stock moves, newest first, with the document that made each: by product, place (`_` for none), source plugin or document',
    })
    .input(StockMoveQuery)
    .output(cursorPageOf(StockMove)),
  totals: base
    .route({
      method: 'GET',
      path: '/stock-moves/totals',
      summary: 'Sum stock moves by product and place',
      description:
        "Each product's moves summed by place: the balance as of `asOf`, or one plugin's share (`source`) to check against its own books. At most 100 products; 400 LIMIT_EXCEEDED past 10000 rows",
    })
    .errors({ LIMIT_EXCEEDED: ERRORS.LIMIT_EXCEEDED })
    .input(StockTotalQuery)
    .output(z.object({ data: z.array(StockTotal).max(STOCK_ROWS_MAX) })),
  balances: base
    .route({
      method: 'GET',
      path: '/stock-moves/balances',
      summary: 'List stock by shelf and lot',
      description:
        'What is on each shelf and in each lot now, by products (at most 100), place, shelf or lot, lots that expire first first; 400 LIMIT_EXCEEDED past 10000 rows',
    })
    .errors({ LIMIT_EXCEEDED: ERRORS.LIMIT_EXCEEDED })
    .input(StockBalanceQuery)
    .output(z.object({ data: z.array(StockBalance).max(STOCK_ROWS_MAX) })),
};
