import { auditLogs, roles, users } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { decodeJwt } from 'jose';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { READ_CONTACTS, tryCall } from './apiKeySupport';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const ONLY_XY = { ...READ_CONTACTS, areas: {}, lifetimeDays: 30 } as const;

describe('API keys and plugins', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let leaveViewer = '';

  /** XY declares two actions; the member's role sees leave and makes keys, nothing more. */
  beforeAll(async () => {
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'XY',
      version: '1',
      permissions: [
        { action: 'xy.leave.view', label: 'See leave requests' },
        { action: 'xy.leave.approve', label: 'Approve leave' },
      ],
    });

    const role = await t.owner().roles.create({
      name: 'Leave viewer',
      permissions: ['xy.leave.view', 'api_keys.create'],
    });

    leaveViewer = role.key;
    await adminDb().update(users).set({ role: role.key }).where(eq(users.id, t.ids.member));
  });

  const session = async (key: string, name = 'xy') =>
    decodeJwt((await t.client(key).plugins.session({ name })).token);

  it("gives a key a token for the plugins it opens: read only for a read key, the maker's actions", async () => {
    const reader = await t.owner().apiKeys.create({
      ...ONLY_XY,
      name: 'XY reader',
      pluginAccess: { xy: 'read' },
    });

    expect(await session(reader.key)).toMatchObject({
      sub: t.ids.owner,
      role: 'api_key',
      access: 'read_only',
      permissions: ['xy.leave.view', 'xy.leave.approve'],
    });

    const writer = await t.owner().apiKeys.create({
      ...ONLY_XY,
      name: 'XY writer',
      pluginAccess: { xy: 'write' },
    });

    expect(await session(writer.key)).toMatchObject({ access: 'full' });
  });

  it('gives a plugin token only the actions the key was given there', async () => {
    const { apiKey, key } = await t.owner().apiKeys.create({
      ...ONLY_XY,
      name: 'Leave reader',
      actions: { xy: ['xy.leave.view'] },
    });

    expect(apiKey).toMatchObject({
      pluginAccess: { xy: 'write' },
      actions: { xy: ['xy.leave.view'] },
    });
    expect(await session(key)).toMatchObject({ access: 'full', permissions: ['xy.leave.view'] });

    await expect(
      t.owner().apiKeys.create({ ...ONLY_XY, name: 'Odd', actions: { xy: ['xy.payroll.run'] } }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('refuses a plugin the key does not open, and records the rule', async () => {
    const contacts = await t.owner().apiKeys.create({
      ...READ_CONTACTS,
      name: 'Contacts',
      lifetimeDays: 30,
    });

    await expect(session(contacts.key)).rejects.toMatchObject({
      code: 'KEY_NOT_ALLOWED',
      message: "This key doesn't open any plugin",
      data: { rule: 'plugins' },
    });

    const xy = await t.owner().apiKeys.create({
      ...ONLY_XY,
      name: 'XY only',
      pluginAccess: { xy: 'read' },
    });

    expect(await tryCall(t.owner(), { id: xy.apiKey.id }, 'plugins.session')).toMatchObject({
      allowed: true,
      rule: 'plugins',
      reason: 'This key calls the plugins it opens',
    });
    await expect(session(xy.key, 'cyberdyne')).rejects.toMatchObject({
      code: 'KEY_NOT_ALLOWED',
      message: "This key doesn't open cyberdyne",
      data: { rule: 'plugin:cyberdyne' },
    });

    const denied = await adminDb()
      .select({ metadata: auditLogs.metadata })
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'api_key.denied'), eq(auditLogs.targetId, xy.apiKey.id)));

    expect(denied.map((row) => row.metadata)).toEqual([
      expect.objectContaining({ procedure: 'plugins.session', rule: 'plugin:cyberdyne' }),
    ]);
  });

  it("carries only the maker's plugin actions, and loses those the maker's role loses", async () => {
    const { key } = await t.member().apiKeys.create({
      ...ONLY_XY,
      name: 'Leave sync',
      pluginAccess: { xy: 'write' },
    });

    expect(await session(key)).toMatchObject({ permissions: ['xy.leave.view'], access: 'full' });

    await adminDb()
      .update(roles)
      .set({ permissions: ['api_keys.create'] })
      .where(and(eq(roles.orgId, t.ids.org), eq(roles.key, leaveViewer)));

    expect(await session(key)).toMatchObject({ permissions: [] });
  });

  it('refuses plugin access a key can’t have', async () => {
    const owner = t.owner();

    await expect(
      owner.apiKeys.create({ ...ONLY_XY, name: 'Missing', pluginAccess: { cyberdyne: 'read' } }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    await expect(
      owner.apiKeys.create({
        ...ONLY_XY,
        name: 'Limited',
        areas: { contacts: 'read' },
        ownRecords: true,
        pluginAccess: { xy: 'read' },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    await expect(
      owner.apiKeys.create({
        ...ONLY_XY,
        kind: 'management',
        name: 'Setup',
        areas: { settings: 'read' },
        pluginAccess: { xy: 'read' },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    await adminDb()
      .update(roles)
      .set({ permissions: ['api_keys.create'] })
      .where(and(eq(roles.orgId, t.ids.org), eq(roles.key, leaveViewer)));

    await expect(
      t.member().apiKeys.create({ ...ONLY_XY, name: 'No XY', pluginAccess: { xy: 'read' } }),
    ).rejects.toMatchObject({ code: 'BEYOND_OWN_PERMISSIONS' });
  });
});
