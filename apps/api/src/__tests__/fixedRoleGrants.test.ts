import { migrationsFolder } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { adminDb, dbError, useTestDatabase } from './db';
import { TEST_RUNTIME_ROLE } from './globalSetup';
import { useTwoOrgs } from './support';

const repair = async () =>
  sql.raw(await readFile(join(migrationsFolder(), '0215_repair_fixed_role_grants.sql'), 'utf8'));

const grants = async () => {
  const { rows } = await adminDb().execute(sql`
    select org_id, key, grantable_permissions from core_roles order by org_id, key
  `);

  return rows;
};

describe('backfilling fixed role grants across organisations', () => {
  useTestDatabase();
  const t = useTwoOrgs();

  it('repairs missing grants under forced RLS and restores the original role', async () => {
    await t.owner().roles.create({ name: 'All actions', permissions: ['*'] });
    await t.other().roles.create({
      name: 'Reader',
      permissions: ['contacts.view'],
      grantablePermissions: ['contacts.view'],
    });

    const expected = await grants();

    // Simulate 0211 running with no tenant in scope. One organisation already has an Admin grant.
    await adminDb().execute(sql`
      update core_roles set grantable_permissions = '{}'
      where key = 'owner' or (key = 'admin' and org_id = ${t.ids.org})
    `);
    expect(await grants()).not.toEqual(expected);

    const migration = await repair();
    await adminDb().transaction(async (tx) => {
      await tx.execute(sql`set local role ${sql.identifier(TEST_RUNTIME_ROLE)}`);
      const scope = sql`select current_user, row_security_active('core_roles') as restricted`;
      const before = (await tx.execute(scope)).rows;
      expect(before).toEqual([{ current_user: TEST_RUNTIME_ROLE, restricted: true }]);
      expect((await tx.execute(sql`select key from core_roles`)).rows).toEqual([]);
      await tx.execute(migration);
      expect((await tx.execute(scope)).rows).toEqual(before);
    });

    expect(await grants()).toEqual(expected);
    await adminDb().execute(migration);
    expect(await grants()).toEqual(expected);
  });

  it('stops a migration account that cannot see every tenant', async () => {
    const migration = await repair();

    const run = adminDb().transaction(async (tx) => {
      await tx.execute(sql`set local role erxes_core_keyed`);
      await tx.execute(migration);
    });

    expect(await dbError(run)).toContain('SET ROLE erxes_core_system');
  });
});
