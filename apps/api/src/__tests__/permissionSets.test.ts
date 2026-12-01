import type { PluginManifest } from '@erxes/core-contract';
import { pluginInstallations, roles } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { createOrganization } from '~/modules/organizations/organizations.service';
import { adminDb, useTestDatabase } from './db';
import { type CoreClient, useTwoOrgs } from './support';

/** The Member role's permissions the plugin declares, as `client`'s organisation has them. */
const membersXy = async (client: CoreClient) =>
  (await client.roles.list()).data
    .find((role) => role.key === 'member')
    ?.permissions.filter((action) => action.startsWith('xy.'));

const MEMBER_SET = { key: 'member', label: 'XY member', defaultRoles: ['member' as const] };

describe('plugin permission sets', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const permissions = [
    { action: 'xy.leave.view', label: 'See leave requests' },
    { action: 'xy.leave.approve', label: 'Approve leave' },
    { action: 'xy.employee.edit', label: 'Edit employees' },
  ];

  const register = async (permissionSets: PluginManifest['permissionSets']) =>
    t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'XY',
      version: '1',
      permissions,
      permissionSets,
    });

  it('offers a plugin’s sets to every member, and a role takes them as plain permissions', async () => {
    await register([
      {
        key: 'manager',
        label: 'XY manager',
        permissions: ['xy.leave.view', 'xy.leave.approve'],
      },
      { key: 'viewer', label: 'XY viewer', permissions: ['xy.leave.view'] },
    ]);

    const sets = await t.member().roles.permissionSets();

    expect(sets.data).toEqual([
      {
        source: 'xy',
        key: 'manager',
        label: 'XY manager',
        description: null,
        permissions: ['xy.leave.view', 'xy.leave.approve'],
      },
      {
        source: 'xy',
        key: 'viewer',
        label: 'XY viewer',
        description: null,
        permissions: ['xy.leave.view'],
      },
    ]);

    const role = await t.owner().roles.create({
      name: 'Team lead',
      permissions: ['contacts.view', ...(sets.data[0]?.permissions ?? [])],
    });

    expect(role.permissions).toEqual(['contacts.view', 'xy.leave.approve', 'xy.leave.view']);
  });

  it('refuses a set naming a permission the plugin does not declare, or a key twice', async () => {
    await expect(
      register([{ key: 'admin', label: 'XY admin', permissions: ['xy.payroll.run'] }]),
    ).rejects.toMatchObject({
      status: 400,
      code: 'UNKNOWN_PERMISSION',
      data: { permissions: ['xy.payroll.run'] },
    });
    await expect(
      register([
        { key: 'viewer', label: 'A', permissions: ['xy.leave.view'] },
        { key: 'viewer', label: 'B', permissions: ['xy.leave.view'] },
      ]),
    ).rejects.toMatchObject({ status: 400, code: 'DUPLICATE_PERMISSION_SET' });
  });

  it('gives a set marked for members to the Member role where the plugin is installed, and keeps what an owner took out', async () => {
    await register([
      { ...MEMBER_SET, permissions: ['xy.leave.view'] },
      { key: 'manager', label: 'XY manager', permissions: ['xy.leave.approve'] },
    ]);

    expect(await membersXy(t.owner())).toEqual(['xy.leave.view']);
    expect(await membersXy(t.other())).toEqual(['xy.leave.view']);

    const member = (await t.owner().roles.list()).data.find((role) => role.key === 'member');

    await t.owner().roles.update({
      key: 'member',
      permissions: (member?.permissions ?? []).filter((action) => action !== 'xy.leave.view'),
    });

    // The plugin starts again, then adds a permission to the set: only the new one is given.
    await register([{ ...MEMBER_SET, permissions: ['xy.leave.view'] }]);
    await register([{ ...MEMBER_SET, permissions: ['xy.leave.view', 'xy.employee.edit'] }]);

    expect(await membersXy(t.owner())).toEqual(['xy.employee.edit']);
    expect(await membersXy(t.other())).toEqual(['xy.employee.edit', 'xy.leave.view']);
  });

  it('gives the set to an organisation that installs the plugin later, or is new', async () => {
    await adminDb()
      .delete(pluginInstallations)
      .where(
        and(eq(pluginInstallations.orgId, t.ids.otherOrg), eq(pluginInstallations.plugin, 'xy')),
      );
    await adminDb()
      .update(roles)
      .set({ permissions: ['contacts.view'] })
      .where(and(eq(roles.orgId, t.ids.otherOrg), eq(roles.key, 'member')));

    expect(await membersXy(t.other())).toEqual([]);

    await t.other().plugins.install({ name: 'xy' });

    expect(await membersXy(t.other())).toEqual(['xy.employee.edit', 'xy.leave.view']);

    const fresh = await createOrganization({
      subdomain: 'initech',
      name: 'Initech',
      owner: { email: 'owner@initech.mn' },
    });

    expect(await membersXy(t.client({ user: fresh.owner.id, org: fresh.organization.id }))).toEqual(
      ['xy.employee.edit', 'xy.leave.view'],
    );
  });
});
