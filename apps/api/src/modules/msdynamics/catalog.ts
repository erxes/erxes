import type { MsdSyncKind } from '@erxes/core-contract';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { repeatWhile } from '~/lib/sequence';
import { type MsdClient, MsdRefused } from './client';
import { Price, priceFilter, priorityOf } from './prices';

/**
 * Pages read at most from one Business Central page (OData's `@odata.nextLink`).
 * A catalog longer than this is refused, never compared in part: a part would
 * show the rest as deleted.
 */
const MAX_PAGES = 1000;

/** An item as Business Central's items page gives it; what erxes doesn't keep stays out. */
export const Item = z.object({
  No: z.string().trim().min(1).max(200),
  Description: z.string().trim().nullish(),
  Type: z.string().nullish(),
  Base_Unit_of_Measure: z.string().trim().nullish(),
  Unit_Price: z.number().nonnegative().nullish(),
  Item_Category_Code: z.string().trim().nullish(),
});

export type Item = z.output<typeof Item>;

/** An item category as Business Central's item categories page gives it. */
export const Category = z.object({
  Code: z.string().trim().min(1).max(200),
  Description: z.string().trim().nullish(),
  Parent_Category: z.string().trim().nullish(),
});

export type Category = z.output<typeof Category>;

/** A customer as Business Central's customers page gives it: a person or a company. */
export const MsdCustomer = z.object({
  No: z.string().trim().min(1).max(200),
  Name: z.string().trim().nullish(),
  Phone_No: z.string().trim().nullish(),
  E_Mail: z.string().trim().nullish(),
  Partner_Type: z.string().nullish(),
});

export type MsdCustomer = z.output<typeof MsdCustomer>;

/**
 * The next page's address, only on the configured address's own origin: the
 * credentials go with it, so an answer can't send them elsewhere.
 */
const nextOf = (link: string | null | undefined, origin: string) => {
  if (!link) return null;

  const next = new URL(link, origin);

  if (next.origin !== origin) {
    throw new MsdRefused(502, `Microsoft Dynamics sent a next page on another host (${next.host})`);
  }

  return next.toString();
};

/**
 * Every row of an OData page the filter picks, page by page; refuses a page
 * longer than `MAX_PAGES` instead of giving part of it. Calls out: outside any scope.
 */
const readAll = async <T extends z.ZodType>(
  client: MsdClient,
  address: string,
  filter: string | undefined,
  row: T,
  select?: string,
) => {
  const first = new URL(address);

  if (filter) first.searchParams.set('$filter', filter);

  if (select) first.searchParams.set('$select', select);

  const page = z.object({ value: z.array(row), '@odata.nextLink': z.string().nullish() });
  const rows: z.output<T>[] = [];
  let next: string | null = first.toString();

  await repeatWhile(MAX_PAGES, async () => {
    if (!next) return false;

    const answer = page.parse(await client.call(next, 'GET'));

    rows.push(...answer.value);
    next = nextOf(answer['@odata.nextLink'], first.origin);

    return next !== null;
  });

  if (next) {
    throw new MsdRefused(
      502,
      `Microsoft Dynamics has over ${MAX_PAGES} pages here; narrow the filter`,
    );
  }

  return rows;
};

/** Every item's number, filter or not: what a product's item still exists by. */
const allItemCodes = async (client: MsdClient, address: string) =>
  new Set(
    (await readAll(client, address, undefined, z.object({ No: z.string().trim() }), 'No')).map(
      (item) => item.No.toLowerCase(),
    ),
  );

/** What one kind is compared from, as Business Central has it now. */
export type Source =
  | {
      kind: 'products';
      items: Item[];
      /** Every item's number, lowercase; with an item filter, more than `items` has. */
      known: Set<string>;
      /** The connection names a sales prices page: prices are the prices check's, not the items'. */
      pricedByList: boolean;
    }
  | { kind: 'categories'; categories: Category[] }
  | { kind: 'prices'; prices: Price[]; priority: string[] }
  | { kind: 'customers'; customers: MsdCustomer[] };

/** The connection's page for a kind; 409 NOT_CONNECTED when it names none. */
const pageOf = (address: string | undefined, label: string) => {
  if (!address) {
    throw fail(
      'NOT_CONNECTED',
      `Add the ${label} address to the Microsoft Dynamics connection in Settings › Integrations`,
    );
  }

  return address;
};

/** Reads what `kind` is compared from. Calls out: outside any scope. */
export const readSource = async (client: MsdClient, kind: MsdSyncKind): Promise<Source> => {
  const { keys } = client;

  switch (kind) {
    case 'products': {
      const address = pageOf(keys.itemApi, 'items');
      const items = await readAll(client, address, keys.itemFilter, Item);

      return {
        kind,
        items,
        // Filtered out is not gone: only an item missing from all of them deletes.
        known: keys.itemFilter
          ? await allItemCodes(client, address)
          : new Set(items.map((item) => item.No.toLowerCase())),
        pricedByList: Boolean(keys.priceApi),
      };
    }

    case 'categories':
      return {
        kind,
        categories: await readAll(
          client,
          pageOf(keys.itemCategoryApi, 'item categories'),
          undefined,
          Category,
        ),
      };
    case 'prices': {
      const priority = priorityOf(keys.pricePriority);

      return {
        kind,
        priority,
        prices: await readAll(
          client,
          pageOf(keys.priceApi, 'sales prices'),
          priceFilter(priority),
          Price,
        ),
      };
    }

    case 'customers':
      return {
        kind,
        customers: await readAll(
          client,
          pageOf(keys.customerApi, 'customers'),
          undefined,
          MsdCustomer,
        ),
      };
  }
};
