import { db } from '@erxes/core-db';
import { scoped } from '~/orpc';
import {
  createLocation,
  listLocations,
  listLots,
  setLocationArchived,
  updateLocation,
  updateLot,
} from './places.service';
import { listStockBalances, listStockMoves, stockTotals } from './reads';
import { replaceStockMoves } from './stockMoves.service';

/** Plugins' documents that move stock, and the moves behind each balance. */
export const stockMovesRouter = {
  replace: scoped.stockMoves.replace.handler(({ input }) => replaceStockMoves(db(), input)),
  list: scoped.stockMoves.list.handler(({ input }) => listStockMoves(db(), input)),
  totals: scoped.stockMoves.totals.handler(({ input }) => stockTotals(db(), input)),
  balances: scoped.stockMoves.balances.handler(({ input }) => listStockBalances(db(), input)),
};

/** Shelves in a place. */
export const stockLocationsRouter = {
  list: scoped.stockLocations.list.handler(({ input }) => listLocations(db(), input)),
  create: scoped.stockLocations.create.handler(({ input }) => createLocation(db(), input)),
  update: scoped.stockLocations.update.handler(({ input: { id, ...changes } }) =>
    updateLocation(db(), id, changes),
  ),
  archive: scoped.stockLocations.archive.handler(({ input }) =>
    setLocationArchived(db(), input.id, true),
  ),
  restore: scoped.stockLocations.restore.handler(({ input }) =>
    setLocationArchived(db(), input.id, false),
  ),
};

/** Lots and serial numbers moves name. */
export const stockLotsRouter = {
  list: scoped.stockLots.list.handler(({ input }) => listLots(db(), input)),
  update: scoped.stockLots.update.handler(({ input: { id, ...changes } }) =>
    updateLot(db(), id, changes),
  ),
};
