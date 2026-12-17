import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { drizzle } from 'drizzle-orm/node-postgres';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PgBoss } from 'pg-boss';
import { connectionSettings, getPool, rootDb } from './client';
import type { Transaction } from './types';

/**
 * The job queue's schema: pg-boss's tables (`apps/api/src/modules/jobs`).
 * They have no `org_id`; a job carries its organisation in its data.
 */
export const QUEUE_SCHEMA = 'core_queue';

/** Installs or upgrades pg-boss's schema, in its own transactions under its own advisory lock. */
const migrateQueue = async () => {
  const boss = new PgBoss({
    ...connectionSettings(),
    max: 1,
    schema: QUEUE_SCHEMA,
    supervise: false,
    schedule: false,
    registerInstance: false,
    persistQueueStats: false,
  });

  await boss.start();
  await boss.stop();
};

/** Core's own tracking table: plugins in the same database keep theirs. */
export const MIGRATIONS_TABLE = '__drizzle_migrations_core';

const migrationsTable = sql`${sql.identifier('public')}.${sql.identifier(MIGRATIONS_TABLE)}`;

/**
 * Where the SQL migrations are: next to a built bundle (`dist/drizzle`,
 * copied by the API build), or this package's `drizzle/`.
 */
export const migrationsFolder = (): string => {
  const here = import.meta.dirname;
  const candidates = [resolve(here, 'drizzle'), resolve(here, '..', 'drizzle')];

  const found = candidates.find((candidate) =>
    existsSync(join(candidate, 'meta', '_journal.json')),
  );

  if (!found) {
    throw new Error(`No migrations found (looked in ${candidates.join(', ')})`);
  }

  return resolve(found);
};

/**
 * After migrating: nobody gets rights on core's tables by default. Core's
 * runtime role is granted explicitly (`core_grant_runtime`); PUBLIC and
 * Supabase's web API roles (`anon`, `authenticated`), which Supabase grants
 * every new table to, get nothing — plugin roles reach core only through the
 * functions meant for them.
 */
const LOCK_DOWN = `
DO $lock$
DECLARE
  t text;
  r text;
BEGIN
  FOR t IN SELECT format('%I.%I', schemaname, tablename) FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'core\\_%' LOOP
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON %s FROM %I', t, r);
      END IF;
    END LOOP;
  END LOOP;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION core_publish_event, core_record_audit, core_live_signal, core_live_topic FROM %I', r);
    END IF;
  END LOOP;
END $lock$;
`;

/**
 * Under row level security Postgres checks the policies before a query's own conditions,
 * unless their functions are LEAKPROOF, so no index can serve `lower(email) = …`, `LIKE`,
 * `ILIKE` or a full-text `tsvector @@ tsquery`: an email lookup, the search box, a "contains"
 * filter and a plugin's word search over a stored tsvector read every row of the organisation.
 * These functions reveal nothing but their result (a malformed pattern's error depends on the
 * pattern alone; a tsquery is parsed before it meets a row).
 */
export const LEAKPROOF_FUNCTIONS = [
  'lower(text)',
  'textlike(text,text)',
  'texticlike(text,text)',
  'ts_match_vq(tsvector,tsquery)',
];

const leakproofList = `ARRAY[${LEAKPROOF_FUNCTIONS.map((fn) => `'${fn}'`).join(', ')}]::regprocedure[]`;

/**
 * Marks `LEAKPROOF_FUNCTIONS` on every run, since a restore or a major upgrade resets
 * built-in functions. Only a superuser may; a host without one keeps them as they are
 * (`blockedIndexFunctions` names them).
 */
const MARK_LEAKPROOF = `
DO $leak$
DECLARE
  f regprocedure;
BEGIN
  IF NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    RETURN;
  END IF;
  FOREACH f IN ARRAY ${leakproofList} LOOP
    IF NOT (SELECT proleakproof FROM pg_proc WHERE oid = f) THEN
      EXECUTE format('ALTER FUNCTION %s LEAKPROOF', f);
    END IF;
  END LOOP;
END $leak$;
`;

/** The `LEAKPROOF_FUNCTIONS` this server has not marked: searches on them can't use an index. */
export const blockedIndexFunctions = async (): Promise<string[]> => {
  const { rows } = await drizzle(getPool()).execute<{ fn: string }>(
    sql.raw(
      `SELECT f::text AS fn FROM unnest(${leakproofList}) f JOIN pg_proc p ON p.oid = f WHERE NOT p.proleakproof`,
    ),
  );

  return rows.map((row) => row.fn);
};

/** drizzle-kit's `meta/_journal.json`: the migrations in the order they apply. */
export const Journal = z.object({ entries: z.array(z.object({ tag: z.string() })) });

export type MigrationSteps = Record<string, (tx: Transaction) => Promise<void>>;

/**
 * Applies pending migrations and returns their tags. pg-boss's schema comes
 * first, so a migration can move rows into its tables. Marks
 * `LEAKPROOF_FUNCTIONS` on every run.
 *
 * One transaction under a transaction-scoped advisory lock: safe with several
 * replicas starting at once and through transaction poolers (PgBouncer,
 * Supavisor), because COMMIT/ROLLBACK always releases the lock. Drizzle's own
 * `migrate()` is not used: it opens its own transaction. Bookkeeping matches
 * Drizzle's (hash + timestamp), so drizzle-kit keeps working.
 */
export const runMigrations = async (
  steps: MigrationSteps,
  folder = migrationsFolder(),
): Promise<string[]> => {
  const migrations = readMigrationFiles({
    migrationsFolder: folder,
    migrationsTable: MIGRATIONS_TABLE,
  });

  const { entries } = Journal.parse(
    JSON.parse(readFileSync(join(folder, 'meta', '_journal.json'), 'utf8')),
  );

  await migrateQueue();

  return rootDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('core:migrate'))`);
    await tx.execute(sql`
      CREATE TABLE IF NOT EXISTS ${migrationsTable} (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      )
    `);

    const { rows } = await tx.execute<{ created_at: string | null }>(
      sql`SELECT created_at FROM ${migrationsTable} ORDER BY created_at DESC LIMIT 1`,
    );

    const last = Number(rows[0]?.created_at ?? 0);

    // Only newer migrations run: when merging branches, renumber yours
    // after the other branch's and give them newer timestamps.
    const pending = migrations.flatMap((migration, index) =>
      migration.folderMillis > last
        ? [{ migration, tag: entries[index]?.tag ?? String(migration.folderMillis) }]
        : [],
    );

    await tx.execute(sql.raw(MARK_LEAKPROOF));

    if (!pending.length) return [];

    // One parameterless string runs as a simple query: every statement in order, in this
    // transaction. A newline before each `;` ends a trailing `--` comment first.
    await pending.reduce<Promise<void>>(async (previous, { migration, tag }) => {
      await previous;

      const script = migration.sql.filter((statement) => statement.trim()).join('\n;\n');

      if (script) await tx.execute(sql.raw(script));

      await steps[tag]?.(tx);
    }, Promise.resolve());

    await tx.execute(
      sql`INSERT INTO ${migrationsTable} (hash, created_at) VALUES ${sql.join(
        pending.map(({ migration }) => sql`(${migration.hash}, ${migration.folderMillis})`),
        sql`, `,
      )}`,
    );
    await tx.execute(sql.raw(LOCK_DOWN));

    return pending.map(({ tag }) => tag);
  });
};
