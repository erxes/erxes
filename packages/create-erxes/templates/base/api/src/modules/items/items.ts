import {
  compileFilter,
  escapeLike,
  type FilterFields,
  FilterParam,
} from '@erxes/plugin-sdk/filter';
import { type ORPCErrorConstructorMap, ORPCError } from '@orpc/server';
import { and, desc, eq, getTableColumns, ilike, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { uniqueViolation } from '#/db/client.ts';
import { ITEM_NAME_INDEX, items } from '#/db/schema.ts';
import { reads, writes } from '#/orpc.ts';

/** What a procedure returns: the row without `org_id`, which the caller already knows. */
const { orgId, ...columns } = getTableColumns(items);

/**
 * What the list's filter bar can filter by: the paths and types of the UI's `ListFilter` fields
 * (`ItemsPage.tsx`), with the column each compares. A rule on another path answers 400.
 */
const FILTER_FIELDS = {
  'subject.name': { type: 'text', expr: items.name },
  'subject.createdBy': { type: 'member', expr: items.createdBy },
} satisfies FilterFields;

const Name = z.string().trim().min(1).max(200);
const Description = z.string().trim().max(5000);

/**
 * The row as the table stores it, flat and under its column names. A value the row lacks is
 * selected by the query and added with `.extend()`; no mapper reshapes rows.
 */
const Item = createSelectSchema(items).omit({ orgId: true });

/** The failures a client can branch on: `isDefinedError(error) && error.code === ...`. */
const itemErrors = {
  ITEM_NAME_TAKEN: {
    status: 409,
    message: 'Another item has this name',
    data: z.object({ name: z.string() }),
  },
};

/** The one place Postgres's 23505 on the name index becomes ITEM_NAME_TAKEN. */
const nameTaken =
  (errors: ORPCErrorConstructorMap<typeof itemErrors>, name: string | undefined) =>
  (error: unknown): never => {
    if (name !== undefined && uniqueViolation(error) === ITEM_NAME_INDEX)
      throw errors.ITEM_NAME_TAKEN({ data: { name } });

    throw error;
  };

/**
 * Newest first, in keyset pages: `nextCursor` is the id to pass for the next page. `filter` and
 * `search` are what the list's filter bar holds (erxes-ui's `useListFilterParams()`).
 */
const list = reads(PERMISSIONS.view)
  .route({ summary: 'List items, newest first, filtered and searched by name' })
  .input(
    z.object({
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.string().optional(),
      limit: z.number().int().min(1).max(100).default(50),
    }),
  )
  .output(z.object({ items: z.array(Item), nextCursor: z.string().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const after = input.cursor
      ? sql`(${items.createdAt}, ${items.id}) < (select created_at, id from ${items} where id = ${input.cursor})`
      : undefined;

    const rows = await tx
      .select(columns)
      .from(items)
      .where(
        and(
          input.search ? ilike(items.name, `%${escapeLike(input.search)}%`) : undefined,
          compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
          after,
        ),
      )
      .orderBy(desc(items.createdAt), desc(items.id))
      .limit(input.limit + 1);

    const page = rows.slice(0, input.limit);

    return {
      items: page,
      nextCursor: rows.length > input.limit ? (page.at(-1)?.id ?? null) : null,
    };
  });

/** One item, for its panel in core's side panel and its own page. */
const get = reads(PERMISSIONS.view)
  .route({ summary: 'Get one item' })
  .input(z.object({ id: z.string() }))
  .output(Item)
  .handler(async ({ input, context: { tx } }) => {
    const [item] = await tx.select(columns).from(items).where(eq(items.id, input.id)).limit(1);

    if (!item) throw new ORPCError('NOT_FOUND', { message: 'No such item' });

    return item;
  });

const create = writes(PERMISSIONS.manage)
  .route({ summary: 'Create an item' })
  .errors(itemErrors)
  .input(z.object({ name: Name, description: Description.default('') }))
  .output(Item)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const [item] = await tx
      .insert(items)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .returning(columns)
      .catch(nameTaken(errors, input.name));

    if (!item) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return item;
  });

const update = writes(PERMISSIONS.manage)
  .route({ summary: 'Rename an item or change its description' })
  .errors(itemErrors)
  // Only the fields sent change, so two edits at once don't undo each other.
  .input(
    z
      .object({ id: z.string(), name: Name.optional(), description: Description.optional() })
      .refine(({ name, description }) => name !== undefined || description !== undefined, {
        error: 'Send a field to change',
      }),
  )
  .output(Item)
  .handler(async ({ input: { id, ...fields }, context: { tx }, errors }) => {
    const [item] = await tx
      .update(items)
      .set(fields)
      .where(eq(items.id, id))
      .returning(columns)
      .catch(nameTaken(errors, fields.name));

    if (!item) throw new ORPCError('NOT_FOUND', { message: 'No such item' });

    return item;
  });

const remove = writes(PERMISSIONS.manage)
  .route({ summary: 'Delete an item' })
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx } }) => {
    const [item] = await tx.delete(items).where(eq(items.id, input.id)).returning({ id: items.id });

    if (!item) throw new ORPCError('NOT_FOUND', { message: 'No such item' });

    return item;
  });

export const itemProcedures = { list, get, create, update, remove };
