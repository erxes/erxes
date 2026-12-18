import { stockDocuments, stockMoves } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { CursorQuery, cursorPageOf, Id, isoDate, LIST_MAX } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import { ProductInventory } from './productInventories';

/** A document's moves at most, as accounting's postings take 2000 lines. */
const LINES_MAX = 2000;

/** One product's move in one place; an amount left out is 0. */
export const StockMoveLine = z.object({
  productId: Id,
  branchId: Id.optional(),
  departmentId: Id.optional(),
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
   * Refuse the document (409 INSUFFICIENT_STOCK, nothing written) when a place it takes from
   * would go below 0: a till selling the last one twice sells it once.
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

export const StockReplaceResult = z.object({
  result: z.enum(STOCK_REPLACE_RESULTS),
  /** The balances of the places and products the document moves now or moved before. */
  data: z.array(ProductInventory).max(LIST_MAX),
});

/** A move, with the document that made it. */
export const StockMove = createSelectSchema(stockMoves, {
  date: isoDate,
  createdAt: isoDate,
})
  .pick({
    id: true,
    productId: true,
    branchId: true,
    departmentId: true,
    count: true,
    cost: true,
    soonIn: true,
    soonOut: true,
    date: true,
    createdAt: true,
  })
  .extend(
    createSelectSchema(stockDocuments).pick({
      source: true,
      docType: true,
      docId: true,
      version: true,
    }).shape,
  );

export type StockMove = z.infer<typeof StockMove>;

export const StockMoveQuery = CursorQuery.extend({
  productId: Id.optional(),
  /** `_` for none. */
  branchId: Id.optional(),
  departmentId: Id.optional(),
  source: z.string().max(64).optional(),
  docType: z.string().max(60).optional(),
  docId: Id.optional(),
});

const base = oc.errors({ ...COMMON_ERRORS, INVALID_PRODUCT: ERRORS.INVALID_PRODUCT });

/**
 * Stock moves: every plugin that moves goods (eCommerce, PMS, accounting) sends its documents'
 * moves here, and `core_product_inventories` holds the balance everyone reads. Plugins write with
 * `inventories:write`; members and plugins with `products:read` read.
 */
export const stockMovesContract = {
  replace: base
    .errors({ INSUFFICIENT_STOCK: ERRORS.INSUFFICIENT_STOCK })
    .route({
      method: 'POST',
      path: '/stock-moves/replace',
      summary: "Replace a document's stock moves",
      description:
        "Replace what one of the calling plugin's documents moves, by `docType` and `docId`: the balances change by the difference, in one transaction. A version older than the last is skipped (`stale`), the same one again is `unchanged`; no lines cancels the document. 400 INVALID_PRODUCT, 409 INSUFFICIENT_STOCK with `requireStock`",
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
};
