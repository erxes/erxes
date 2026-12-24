import type { Db } from '@erxes/core-db';
import { sql } from 'drizzle-orm';

/**
 * Row locks for read-modify-write inside the request's transaction: whoever
 * comes second waits, then reads what the first one wrote (no lost updates).
 * Ids are locked in a fixed order, so two callers can't deadlock.
 */
export const lockRows = async (
  client: Db,
  table:
    | 'core_customers'
    | 'core_companies'
    | 'core_fields'
    | 'core_files'
    | 'core_notes'
    | 'core_products',
  ids: string[],
) => {
  if (!ids.length) return;

  await client.execute(sql`
    select 1 from ${sql.identifier(table)}
    where id in (${sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )})
    order by id
    for update
  `);
};

/**
 * Serialises changes to who runs an organisation (roles, disabling): two
 * owners demoting each other at once can't leave it without an owner. Locks
 * the scope's organisation (`withOrg`). "No key": rows that name the organisation, such as a
 * plugin's audit entry, needn't wait for it, or the two could deadlock over the audit log.
 */
export const lockOrganization = (client: Db) =>
  client.execute(sql`select 1 from core_organizations for no key update`);

/**
 * Transaction-scoped locks on any keys (released at commit or rollback), in
 * one statement. Keys are locked in a fixed order, so two callers can't deadlock.
 */
export const lockKeys = async (client: Db, keys: string[]) => {
  if (!keys.length) return;

  await client.execute(sql`
    select pg_advisory_xact_lock(hashtext(key))
    from unnest(array[${sql.join(
      keys.toSorted().map((key) => sql`${key}`),
      sql`, `,
    )}]::text[]) as key
  `);
};
