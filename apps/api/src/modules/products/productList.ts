import type { CursorQuery, ProductKind, ProductStatus } from '@erxes/core-contract';
import { caller, type Db, productCategories, products } from '@erxes/core-db';
import { and, arrayContains, desc, eq, ilike, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { unique } from '~/lib/contacts';
import { containsPattern, keysetPage } from '~/lib/keyset';
import { hasAnyTag } from '~/modules/tags/tagLinks';
import { type DataSortInput, dataSort } from '~/modules/views/dataFilterFields';
import { compileRecordFilter } from '~/modules/views/recordFilter';
import { productColumns } from './productChecks';
import { remainderFilter } from './productInventories.service';

interface ProductQuery {
  search?: string;
  kind?: ProductKind;
  status: ProductStatus;
  categoryId?: string;
  parentId?: string;
  tagIds?: string[];
  plugin?: string;
  all: boolean;
  filter?: string;
  branchId?: string;
  departmentId?: string;
  minRemainder?: number;
  maxRemainder?: number;
  vendorId?: string;
}

/** Products in a category or any of its subcategories. */
const inCategory = (categoryId: string) => sql`${products.categoryId} in (
  with recursive tree as (
    select id from ${productCategories} where id = ${categoryId}
    union all
    select c.id from ${productCategories} c join tree on c.parent_id = tree.id
  )
  select id from tree
)`;

/** A plugin lists the products it uses unless it asks for `all`; members may filter by plugin. */
const usedBy = (query: ProductQuery) => {
  const who = caller();
  const plugin = who.type === 'plugin' && !query.all ? who.plugin : query.plugin;

  return plugin ? arrayContains(products.plugins, [plugin]) : undefined;
};

/** Name, short name or code contains the text, or one of the barcodes is it. */
export const productSearch = (search: string) => {
  const pattern = containsPattern(search);

  return or(
    ilike(products.name, pattern),
    ilike(products.shortName, pattern),
    ilike(products.code, pattern),
    arrayContains(products.barcodes, [search]),
  );
};

export const listProducts = async (
  client: Db,
  query: CursorQuery & ProductQuery & DataSortInput,
) => {
  const filter = await compileRecordFilter(client, 'product', query.filter);

  return keysetPage(
    client,
    {
      table: products,
      id: products.id,
      createdAt: products.createdAt,
      sort: await dataSort(client, 'product', query),
    },
    and(
      eq(products.status, query.status),
      filter,
      query.kind ? eq(products.kind, query.kind) : undefined,
      query.categoryId ? inCategory(query.categoryId) : undefined,
      query.parentId ? eq(products.parentId, query.parentId) : undefined,
      query.vendorId ? eq(products.vendorId, query.vendorId) : undefined,
      query.tagIds?.length ? hasAnyTag('product', products.id, query.tagIds) : undefined,
      usedBy(query),
      remainderFilter(query),
      query.search ? productSearch(query.search) : undefined,
    ),
    query,
    (where, orderBy, limit) =>
      client
        .select(productColumns)
        .from(products)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );
};

/**
 * The code after this one: its last number plus 1, as long as it was (`A-009` → `A-010`,
 * `A-99` → `A-100`); without a number, its last character's next (`AB` → `AC`).
 */
const followingCode = (code: string): string | null => {
  const digits = /\d+$/.exec(code)?.[0];

  if (digits) {
    return `${code.slice(0, -digits.length)}${(BigInt(digits) + 1n).toString().padStart(digits.length, '0')}`;
  }

  const characters = Array.from(code);
  const last = characters.at(-1)?.codePointAt(0);

  if (last === undefined || last >= 0x10ffff) return null;

  return [...characters.slice(0, -1), String.fromCodePoint(last + 1)].join('');
};

/** The code after the highest in the category and its subcategories: the longest, then the greatest. */
export const nextProductCode = async (client: Db, categoryId: string) => {
  const [last] = await client
    .select({ code: products.code })
    .from(products)
    .where(and(inCategory(categoryId), isNotNull(products.code)))
    .orderBy(desc(sql`char_length(${products.code})`), desc(products.code))
    .limit(1);

  return { code: last?.code ? followingCode(last.code) : null };
};

/** The given products in the order asked, archived ones too; unknown ids are left out. */
export const lookupProducts = async (client: Db, ids: string[]) => {
  const wanted = unique(ids);

  const rows = wanted.length
    ? await client.select(productColumns).from(products).where(inArray(products.id, wanted))
    : [];

  const byId = new Map(rows.map((row) => [row.id, row]));

  return { data: wanted.flatMap((id) => byId.get(id) ?? []) };
};
