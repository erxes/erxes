import type { StockLot } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { addDays, parseISO } from 'date-fns';
import { toIsoDay } from 'erxes-ui';
import { parseAsBoolean, parseAsInteger, parseAsString, useQueryStates } from 'nuqs';
import { useDeferredValue } from 'react';
import { useCursorList } from '~/lib/cursorList';
import { useOrgToday } from './useStock';

/** RecordTable remembers the scroll position of the list under this key. */
const LOTS_SESSION_KEY = 'core_stock_lots_cursor';

/** The "Expiring" filter's choices, in days from today. */
export const EXPIRING_DAYS = [7, 30, 90, 180] as const;

const lotsFilters = {
  searchValue: parseAsString,
  expiring: parseAsInteger,
  inStock: parseAsBoolean,
  held: parseAsBoolean,
};

/**
 * The list's filters from the URL as `stockLots.list` takes them: a number's start, lots that
 * expire within `expiring` days (expired ones too), only those with stock left, only those on hold.
 */
const useLotsFilters = () => {
  const [{ searchValue, expiring, inStock, held }] = useQueryStates(lotsFilters);
  const today = useOrgToday();
  const number = useDeferredValue(searchValue?.trim() ?? '');

  return {
    number: number || undefined,
    expiresBy: expiring === null ? undefined : toIsoDay(addDays(parseISO(today), expiring)),
    inStock: inStock ?? undefined,
    held: held ?? undefined,
  };
};

/** Lots and serial numbers by every filter, as a keyset list, and whether any filter is on. */
export const useLots = () => {
  const filters = useLotsFilters();

  const cursor = useCursorList<StockLot>({
    sessionKey: LOTS_SESSION_KEY,
    filters,
    options: (paging) =>
      orpc.stockLots.list.infiniteOptions({
        input: (page) => ({ ...page, ...filters }),
        ...paging,
      }),
  });

  return { cursor, filtered: Object.values(filters).some((value) => value !== undefined) };
};
