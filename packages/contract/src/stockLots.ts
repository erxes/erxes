import { stockLots } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { CursorQuery, cursorPageOf, Id, isoDate, QueryBoolean } from './common';
import { COMMON_ERRORS } from './errors';

/** A lot of a product (a batch with its expiry), or one unit's serial number, with how many are in stock. */
export const StockLot = createSelectSchema(stockLots, {
  id: Id,
  productId: Id,
  expiresOn: () => z.iso.date().nullable(),
  madeOn: () => z.iso.date().nullable(),
  createdAt: isoDate,
})
  .pick({
    id: true,
    productId: true,
    number: true,
    expiresOn: true,
    madeOn: true,
    createdAt: true,
  })
  .extend({
    /** In stock across every place. */
    count: z.number(),
  });

export type StockLot = z.infer<typeof StockLot>;

export const StockLotQuery = CursorQuery.extend({
  productId: Id.optional(),
  /** Lots whose number starts with it. */
  number: z.string().trim().min(1).max(100).optional(),
  /** Lots that expire on or before the day (expired ones too). */
  expiresBy: z.iso.date().optional(),
  /** Only lots with stock left. */
  inStock: QueryBoolean.optional(),
});

const base = oc.errors(COMMON_ERRORS);

/** Lots and serial numbers: core makes them when a move names one; members fix their dates. */
export const stockLotsContract = {
  list: base
    .route({
      method: 'GET',
      path: '/stock-lots',
      summary: 'List lots',
      description:
        "Lots and serial numbers with what is in stock, those that expire first first: a product's, those that expire by a day, or by number",
    })
    .input(StockLotQuery)
    .output(cursorPageOf(StockLot)),
  update: base
    .route({
      method: 'PATCH',
      path: '/stock-lots/{id}',
      summary: "Change a lot's dates",
      description: 'Its expiry or make day; null clears it',
    })
    .input(
      z.object({
        id: Id,
        expiresOn: z.iso.date().nullable().optional(),
        madeOn: z.iso.date().nullable().optional(),
      }),
    )
    .output(StockLot),
};
