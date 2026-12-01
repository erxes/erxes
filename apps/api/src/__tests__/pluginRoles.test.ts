import { pluginInstallations, plugins } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import { Client } from 'pg';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createOrganization } from '~/modules/organizations/organizations.service';
import { pluginRoleSql } from '~/modules/plugins/pluginRole';
import { adminDb, testDatabaseUrl, useTestDatabase } from './db';

/** Runs `fn` on a connection acting as the testxy plugin's database role. */
const asPlugin = async <T>(fn: (client: Client) => Promise<T>) => {
  const url = new URL(testDatabaseUrl());

  if (url.port === '6543') url.port = '5432';

  const client = new Client({ connectionString: url.toString() });

  await client.connect();

  try {
    await client.query('SET ROLE erxes_plugin_testxy');

    return await fn(client);
  } finally {
    await client.end();
  }
};

/** The error message a statement fails with, or null. */
const fails = (client: Client, statement: string, params: string[] = []) =>
  client.query(statement, params).then(
    () => null,
    (error: Error) => error.message,
  );

/** What core_plugin_tenancy_problems lists for the testxy plugin's tables. */
const problems = async () =>
  (
    await adminDb().execute<{ problem: string }>(
      sql`select core_plugin_tenancy_problems('testxy') as problem`,
    )
  ).rows.map((row) => row.problem);

/** The id a core function returned. */
const idFrom = async (client: Client, statement: string, params: string[]) =>
  (await client.query<{ id: string | null }>(statement, params)).rows[0]?.id;

/** Whether the testpw plugin's role may sign in, and its stored password hash. */
const login = async () =>
  (
    await adminDb().execute<{ canLogin: boolean; password: string | null }>(
      sql`select rolcanlogin as "canLogin", rolpassword as password from pg_authid where rolname = 'erxes_plugin_testpw'`,
    )
  ).rows[0];

/** A plugin's database role can't read, change or drop core data, and can't act as another plugin. */
describe('plugin database roles', { timeout: 240_000 }, () => {
  useTestDatabase();

  let orgA = '';
  let orgB = '';

  beforeAll(async () => {
    const alpha = await createOrganization({
      subdomain: 'alpha',
      name: 'Alpha',
      owner: { email: 'a@alpha.mn' },
    });

    const beta = await createOrganization({
      subdomain: 'beta',
      name: 'Beta',
      owner: { email: 'b@beta.mn' },
    });

    orgA = alpha.organization.id;
    orgB = beta.organization.id;
    await adminDb().insert(plugins).values({ name: 'testxy' }).onConflictDoNothing();
    await adminDb()
      .insert(pluginInstallations)
      .values({ orgId: orgA, plugin: 'testxy', grantedScopes: [] })
      .onConflictDoNothing();
    await adminDb().execute(sql.raw(pluginRoleSql('testxy')));
    await adminDb().execute(sql.raw('GRANT erxes_plugin_testxy TO current_user'));
    await adminDb().execute(
      sql`insert into core_customers (id, org_id, first_name) values ('c-1', ${orgA}, 'Keep me')`,
    );
  });

  it('has no rights on core tables: no reading, deleting, dropping or truncating', async () => {
    await asPlugin(async (client) => {
      expect(await fails(client, 'select * from core_customers')).toMatch(/permission denied/);
      expect(await fails(client, 'delete from core_customers')).toMatch(/permission denied/);
      expect(await fails(client, 'truncate core_audit_logs')).toMatch(
        /permission denied|append-only/,
      );
      expect(await fails(client, 'drop table core_customers')).toMatch(/must be owner/);
      expect(
        await fails(client, 'update core_plugin_installations set status = $1', ['active']),
      ).toMatch(/permission denied/);
      expect(await fails(client, 'alter table core_users disable row level security')).toMatch(
        /must be owner/,
      );
    });

    const [kept] = (
      await adminDb().execute<{ first_name: string }>(
        sql`select first_name from core_customers where id = 'c-1'`,
      )
    ).rows;

    expect(kept?.first_name).toBe('Keep me');
  });

  it('reaches core only through its functions, as itself', async () => {
    await asPlugin(async (client) => {
      expect(
        await idFrom(client, 'select core_publish_event($1, $2, $3) as id', [
          orgA,
          'testxy',
          'testxy.leave.approved',
        ]),
      ).toEqual(expect.any(String));
      expect(
        await fails(client, 'select core_publish_event($1, $2, $3)', [
          orgA,
          'xy',
          'xy.leave.approved',
        ]),
      ).toMatch(/plugin testxy, not xy/);
      // Not installed in organisation B.
      expect(
        await fails(client, 'select core_publish_event($1, $2, $3)', [
          orgB,
          'testxy',
          'testxy.leave.approved',
        ]),
      ).toMatch(/not installed/);
      expect(
        await idFrom(client, 'select core_record_audit($1, $2, $3) as id', [
          orgA,
          'testxy',
          'testxy.employee.deleted',
        ]),
      ).toEqual(expect.any(String));
    });
  });

  it('keeps its own tables per organisation with core_enable_tenant_rls', async () => {
    await asPlugin(async (client) => {
      await client.query(
        'create table testxy_items (id text primary key, org_id text not null, name text)',
      );
      await client.query(`select core_enable_tenant_rls('testxy_items')`);
      await client.query('begin');
      await client.query(`select set_config('app.org_id', $1, true)`, [orgA]);
      await client.query(`insert into testxy_items values ('i1', $1, 'mine')`, [orgA]);
      expect(
        await fails(client, `insert into testxy_items values ('i2', $1, 'theirs')`, [orgB]),
      ).toMatch(/row-level security/);
      await client.query('rollback');
      await client.query('begin');
      await client.query(`select set_config('app.org_id', $1, true)`, [orgA]);
      await client.query(`insert into testxy_items values ('i1', $1, 'mine')`, [orgA]);
      await client.query('commit');

      // Another organisation's transaction sees nothing of A's.
      await client.query('begin');
      await client.query(`select set_config('app.org_id', $1, true)`, [orgB]);
      expect((await client.query('select * from testxy_items')).rows).toEqual([]);
      expect((await client.query('delete from testxy_items')).rowCount).toBe(0);
      await client.query('commit');
      // Without an organisation: nothing at all.
      expect((await client.query('select * from testxy_items')).rows).toEqual([]);
    });
  });

  it('can refuse overlapping rows with a btree_gist exclusion constraint', async () => {
    await asPlugin(async (client) => {
      // A slot per spot may not overlap another in the same organisation.
      await client.query(
        `create table testxy_slots (
          id text primary key, org_id text not null, spot_id text not null, during tstzrange not null,
          constraint testxy_slots_no_overlap exclude using gist (org_id with =, spot_id with =, during with &&)
        )`,
      );
      await client.query(`select core_enable_tenant_rls('testxy_slots')`);
      await client.query('begin');
      await client.query(`select set_config('app.org_id', $1, true)`, [orgA]);

      const book = (id: string, from: string, to: string) =>
        fails(client, `insert into testxy_slots values ($1, $2, 'r1', tstzrange($3, $4))`, [
          id,
          orgA,
          from,
          to,
        ]);

      expect(await book('b1', '2026-12-01 14:00Z', '2026-12-03 12:00Z')).toBeNull();
      expect(await book('b2', '2026-12-02 14:00Z', '2026-12-04 12:00Z')).toMatch(
        /testxy_slots_no_overlap/,
      );
      await client.query('rollback');
    });
  });

  it('lists its tables that are open to every organisation or misnamed', async () => {
    await asPlugin(async (client) => {
      await client.query('create table testxy_open (id text primary key, org_id text not null)');
      await client.query('create table payroll (id text primary key, org_id text not null)');
      await client.query(`select core_enable_tenant_rls('payroll')`);
      // Its own migration bookkeeping passes; another plugin's name doesn't.
      await client.query('create table __drizzle_migrations_testxy (id serial primary key)');
      await client.query('create table __drizzle_migrations_xy (id serial primary key)');
    });

    expect(await problems()).toEqual([
      "__drizzle_migrations_xy: owned by plugin testxy, so its name must start with testxy_, row level security is off, row level security is not forced, no tenant policy: run SELECT core_enable_tenant_rls('__drizzle_migrations_xy')",
      'payroll: owned by plugin testxy, so its name must start with testxy_',
      "testxy_open: row level security is off, row level security is not forced, no tenant policy: run SELECT core_enable_tenant_rls('testxy_open')",
    ]);

    await asPlugin(async (client) => {
      await client.query(`select core_enable_tenant_rls('testxy_open')`);
      await client.query('create policy everyone on testxy_open using (true)');
    });

    expect(await problems()).toEqual([
      "__drizzle_migrations_xy: owned by plugin testxy, so its name must start with testxy_, row level security is off, row level security is not forced, no tenant policy: run SELECT core_enable_tenant_rls('__drizzle_migrations_xy')",
      'payroll: owned by plugin testxy, so its name must start with testxy_',
      'testxy_open: permissive policy everyone is not the tenant check, so it lets more rows through',
    ]);

    await asPlugin(async (client) => {
      await client.query('drop policy everyone on testxy_open');
      await client.query('alter table payroll rename to testxy_payroll');
      await client.query('drop table __drizzle_migrations_xy');
    });

    expect(await problems()).toEqual([]);
  });

  it('grants again without a password and leaves the login and its password as they were', async () => {
    await adminDb().execute(sql.raw(pluginRoleSql('testpw', 'first-password-of-32-characters')));
    const before = await login();

    await adminDb().execute(sql.raw(pluginRoleSql('testpw')));

    expect(before?.canLogin).toBe(true);
    expect(before?.password).toMatch(/^SCRAM-SHA-256\$/);
    expect(await login()).toEqual(before);
  });
});
