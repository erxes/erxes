import type { MsdSyncKind } from '@erxes/core-contract';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { repeatWhile } from '~/lib/sequence';
import type { MsdClient } from './client';
import { Price, priceFilter, priorityOf } from './prices';

/** Pages read at most from one page of Business Central at a time (OData's `@odata.nextLink`). */
const MAX_PAGES = 200;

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

/** Every row of an OData page the filter picks, page by page. Calls out: outside any scope. */
const readAll = async <T extends z.ZodType>(
  client: MsdClient,
  address: string,
  filter: string | undefined,
  row: T,
) => {
  const first = new URL(address);

  if (filter) first.searchParams.set('$filter', filter);

  const page = z.object({ value: z.array(row), '@odata.nextLink': z.string().nullish() });
  const rows: z.output<T>[] = [];
  let next: string | null = first.toString();

  await repeatWhile(MAX_PAGES, async () => {
    if (!next) return false;

    const answer = page.parse(await client.call(next, 'GET'));

    rows.push(...answer.value);
    next = answer['@odata.nextLink'] ?? null;

    return next !== null;
  });

  return rows;
};

/** What one kind is compared from, as Business Central has it now. */
export type Source =
  | {
      kind: 'products';
      items: Item[];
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
    case 'products':
      return {
        kind,
        items: await readAll(client, pageOf(keys.itemApi, 'items'), keys.itemFilter, Item),
        pricedByList: Boolean(keys.priceApi),
      };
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
