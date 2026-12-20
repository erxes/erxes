import { stockLocations } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate, listOf, QueryBoolean } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';

/** A shelf, bin or room in a place (a branch and a department), where goods are put and taken. */
export const StockLocation = createSelectSchema(stockLocations, {
  id: Id,
  branchId: () => Id,
  departmentId: () => Id,
  createdAt: isoDate,
  archivedAt: isoDate,
}).pick({
  id: true,
  branchId: true,
  departmentId: true,
  name: true,
  /** What a scanner reads off the label, unique in the organisation. */
  code: true,
  createdAt: true,
  archivedAt: true,
});

export type StockLocation = z.infer<typeof StockLocation>;

export const StockLocationQuery = z.object({
  /** `_` for none. */
  branchId: Id.optional(),
  departmentId: Id.optional(),
  archived: QueryBoolean.optional(),
});

const LocationFields = createUpdateSchema(stockLocations, {
  name: (name) => name.trim().min(1).max(100),
  code: (code) => code.trim().min(1).max(100),
  branchId: () => Id,
  departmentId: () => Id,
}).pick({ name: true, code: true, branchId: true, departmentId: true });

const base = oc.errors({
  ...COMMON_ERRORS,
  LOCATION_IN_USE: ERRORS.LOCATION_IN_USE,
  INVALID_STOCK_PLACE: ERRORS.INVALID_STOCK_PLACE,
});

/** Shelves by place. Moves name one with `locationId`; stock on none is in the place itself. */
export const stockLocationsContract = {
  list: base
    .route({
      method: 'GET',
      path: '/stock-locations',
      summary: 'List stock locations',
      description:
        'Shelves by place and name: one place (`_` for none), or all; archived ones with `archived`',
    })
    .input(StockLocationQuery)
    .output(listOf(StockLocation)),
  create: base
    .route({
      method: 'POST',
      path: '/stock-locations',
      successStatus: 201,
      summary: 'Add a stock location',
      description:
        'A shelf in a place. 409 TAKEN (the name in the same place, or the code anywhere); 400 INVALID_STOCK_PLACE (a `branchId` that is not a branch of the organisation, or a `departmentId` not a department)',
    })
    .input(LocationFields.required({ name: true }))
    .output(StockLocation),
  update: base
    .route({
      method: 'PATCH',
      path: '/stock-locations/{id}',
      summary: 'Change a stock location',
      description:
        'Its name or code (null clears it). A shelf holding stock keeps its place. 409 TAKEN',
    })
    .input(
      LocationFields.pick({ name: true, code: true })
        .extend({ id: Id })
        .refine((value) => Object.keys(value).some((key) => key !== 'id'), 'nothing to update'),
    )
    .output(StockLocation),
  archive: base
    .route({
      method: 'POST',
      path: '/stock-locations/{id}/archive',
      summary: 'Archive a stock location',
      description:
        'Hide an empty shelf from pickers; its moves keep it. 409 LOCATION_IN_USE while it holds stock',
    })
    .input(z.object({ id: Id }))
    .output(StockLocation),
  restore: base
    .route({
      method: 'POST',
      path: '/stock-locations/{id}/restore',
      summary: 'Restore a stock location',
      description: 'Make an archived shelf usable again',
    })
    .input(z.object({ id: Id }))
    .output(StockLocation),
};
