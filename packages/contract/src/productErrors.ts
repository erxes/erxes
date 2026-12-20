import { z } from 'zod';

/** Products' and stock's codes, part of `ERRORS`. */
export const PRODUCT_ERRORS = {
  INVALID_CATEGORY: { status: 400 },
  CATEGORY_HAS_CHILDREN: { status: 409 },
  INVALID_PRODUCT: { status: 400 },
  // A document would take a place's stock below 0 (`stockMoves.replace` with `requireStock`).
  INSUFFICIENT_STOCK: {
    status: 409,
    data: z.object({
      productId: z.string(),
      branchId: z.string().nullable(),
      departmentId: z.string().nullable(),
      /** The shelf and lot that ran short, when one did; null for the place as a whole. */
      locationId: z.string().nullable().optional(),
      lotId: z.string().nullable().optional(),
      /** What there was to take: on hand less what others reserved. */
      remainder: z.number(),
    }),
  },
  // A shelf still holds stock: move it out before archiving the shelf.
  LOCATION_IN_USE: { status: 409, data: z.object({ count: z.number() }) },
  // A serial number in stock already came in again (`stockMoves.replace`).
  SERIAL_IN_STOCK: {
    status: 409,
    data: z.object({ productId: z.string(), number: z.string() }),
  },
  // A serial-tracked product came in without its serial number, or in part of a unit
  // (`stockMoves.replace`): each unit comes in whole, under its own number.
  SERIAL_NUMBER_REQUIRED: { status: 400, data: z.object({ productId: z.string() }) },
  // A stock place names a unit that is not a branch (`branchId`) or a department
  // (`departmentId`) of the organisation; `id` is the unit asked for.
  INVALID_STOCK_PLACE: {
    status: 400,
    data: z.object({ field: z.string(), id: z.string() }),
  },
  // Goods coming in with no branch and no department, while the organisation keeps stock at
  // branches or departments: the empty place is the single warehouse of an organisation with one.
  EMPTY_STOCK_PLACE: { status: 409 },
  // A branch or department that holds stock or shelves: move the stock out first.
  UNIT_HOLDS_STOCK: { status: 409 },
  // With the accounting plugin installed, stock is adjusted by hand there, not with
  // `productInventories.set` or `increase`.
  STOCK_KEPT_BY_ACCOUNTING: { status: 403 },
  PLUGIN_NOT_INSTALLED: { status: 400 },
  // A member took an active plugin off a product's "Used by": only the plugin stops using it.
  PLUGIN_USES_PRODUCT: { status: 409, data: z.object({ plugins: z.array(z.string()) }) },
} as const;
