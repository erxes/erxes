import type { CursorQuery, ProductKind, ProductStatus } from '@erxes/core-contract';
import { caller, type Db, productCategories, products } from '@erxes/core-db';
import { and, arrayContains, desc, eq, ilike, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { unique } from '~/lib/contacts';
import { containsPattern, keysetPage } from '~/lib/keyset';
import { hasAnyTag } from '~/modules/tags/tagLinks';
import { type DataSortInput, dataSort } from '~/modules/views/dataFilterFields';
import { compileRecordFilter } from '~/modules/views/recordFilter';
import { hasBarcode } from './productBarcodes';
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
    hasBarcode(products.id, search),
  );
};

/**
 * The list's order without a `sortField`: by code, in code point order as accounting's reports
 * sort it, products without a code last (`core_products_org_code_idx`).
 */
const BY_CODE = { expr: sql`${products.code} collate "C"`, descending: false };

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
      sort: (await dataSort(client, 'product', query)) ?? BY_CODE,
    },
    and(
      eq(products.status, query.status),
      filter,
      query.kind ? eq(products.kind, query.kind) : undefined,
      query.categoryId ? inCategory(query.categoryId) : undefined,
      query.parentId ? eq(products.parentId, query.parentId) : undefined,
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

/** How many codes after the highest are tried before giving up on a suggestion. */
const NEXT_CODE_TRIES = 50;

/**
 * The codes after this one: its last number plus 1, 2 …, as long as it was (`A-009` → `A-010`,
 * `A-99` → `A-100`). None when it doesn't end in a number.
 */
const followingCodes = (code: string): string[] => {
  const digits = /\d+$/.exec(code)?.[0];

  if (!digits) return [];

  const prefix = code.slice(0, -digits.length);

  return Array.from(
    { length: NEXT_CODE_TRIES },
    (_, step) =>
      `${prefix}${(BigInt(digits) + BigInt(step + 1)).toString().padStart(digits.length, '0')}`,
  );
};

/**
 * The first free code after the highest in the category and its subcategories (the longest,
 * then the greatest). Codes are unique across the catalog, so one another category took is
 * skipped. Null when the highest doesn't end in a number.
 */
export const nextProductCode = async (client: Db, categoryId: string) => {
  const [last] = await client
    .select({ code: products.code })
    .from(products)
    .where(and(inCategory(categoryId), isNotNull(products.code)))
    .orderBy(desc(sql`char_length(${products.code})`), desc(products.code))
    .limit(1);

  const candidates = last?.code ? followingCodes(last.code) : [];

  if (!candidates.length) return { code: null };

  const taken = new Set(
    (
      await client
        .select({ code: sql<string>`lower(${products.code})` })
        .from(products)
        .where(
          inArray(
            sql`lower(${products.code})`,
            candidates.map((code) => code.toLowerCase()),
          ),
        )
    ).map((row) => row.code),
  );

  return { code: candidates.find((code) => !taken.has(code.toLowerCase())) ?? null };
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
