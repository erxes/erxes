import type { PluginManifest } from '@erxes/core-contract';
import {
  createCoreClient,
  PluginCallError,
  verifyPluginCall,
  verifyPluginSession,
} from '@erxes/plugin-sdk';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import type { z } from 'zod';
import { config } from '~/config';
import { rotatePluginSecret } from '~/modules/plugins/plugins.service';
import { useTestDatabase } from './db';
import { HR_SECRET } from './plugin';
import { useTwoOrgs } from './support';

const READS = ['stark.item.view', 'stark.pos_order.view'];

/** XY (the test plugin) reads items and POS orders from stark. */
const xyManifest = (version: string): z.input<typeof PluginManifest> => ({
  title: 'XY',
  version,
  scopes: ['notifications:write'],
  pluginReads: [{ plugin: 'stark', permissions: READS, reason: 'Post stark to the ledger' }],
});

describe('one plugin reading another plugin API', { timeout: 60_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** Stark' API: it accepts a plugin call as a member and says who called (401 otherwise). */
  const answer = async (path: string | undefined, authorization: string | undefined) => {
    const token = authorization?.slice('Bearer '.length) ?? '';

    const member = await verifyPluginCall(token, { coreUrl: t.url(''), plugin: 'stark' }).catch(
      () => null,
    );

    if (!member) return { status: 401, body: '' };

    return {
      status: 200,
      body: JSON.stringify({
        path,
        orgId: member.orgId,
        userId: member.userId,
        plugin: member.plugin,
        permissions: member.permissions,
        canView: member.can('stark.item.view'),
        canManage: member.can('stark.item.manage'),
        canChange: member.canChange(),
      }),
    };
  };

  const stark = createServer((req, res) => {
    void answer(req.url, req.headers.authorization).then(({ status, body }) =>
      res.writeHead(status, { 'content-type': 'application/json' }).end(body),
    );
  });

  let starkUrl = '';

  beforeAll(async () => {
    stark.listen(0, '127.0.0.1');
    await once(stark, 'listening');

    const address = stark.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    starkUrl = `http://127.0.0.1:${address.port}/api`;
  });

  afterAll(() => {
    stark.close();
  });

  /** Registers the stark plugin (installed everywhere: auto-install) with this manifest. */
  const registerStark = async (manifest: Partial<PluginManifest> = {}) => {
    const secret = await rotatePluginSecret('stark');
    const core = createCoreClient({ coreUrl: t.url(''), plugin: 'stark', clientSecret: secret });

    await core.registerManifest({
      title: 'Stark',
      version: '1.0.0',
      api: { url: starkUrl },
      scopes: [],
      permissions: [
        { action: 'stark.item.view', label: 'View items' },
        { action: 'stark.item.manage', label: 'Manage items' },
      ],
      ...manifest,
    });
  };

  const registerXy = async (version: string, manifest = xyManifest(version)) =>
    t.client(await t.pluginToken()).plugins.registerManifest(manifest);

  const xyCore = () =>
    createCoreClient({ coreUrl: t.url(''), plugin: 'xy', clientSecret: HR_SECRET });

  const xyListing = async (client = t.owner()) =>
    (await client.plugins.list({})).data.find((plugin) => plugin.name === 'xy');

  it("checks that reads name another plugin's own permissions", async () => {
    await expect(
      registerXy('1.0.0', {
        ...xyManifest('1.0.0'),
        pluginReads: [{ plugin: 'xy', permissions: ['xy.leave.view'], reason: 'Itself' }],
      }),
    ).rejects.toMatchObject({ status: 400, code: 'NAMESPACE_REQUIRED' });
    await expect(
      registerXy('1.0.0', {
        ...xyManifest('1.0.0'),
        pluginReads: [{ plugin: 'stark', permissions: ['cyberdyne.order.view'], reason: 'Orders' }],
      }),
    ).rejects.toMatchObject({ status: 400, code: 'NAMESPACE_REQUIRED' });
  });

  it('waits for the owner of each organisation to approve the reads', async () => {
    await registerStark();
    config.plugins.autoInstall = false;
    await registerXy('2.0.0').finally(() => {
      config.plugins.autoInstall = true;
    });

    const listing = await xyListing();

    expect(listing).toMatchObject({
      needsApproval: true,
      manifest: { pluginReads: [{ plugin: 'stark', permissions: READS }] },
    });
    expect(listing?.requestedScopes).toEqual(
      expect.arrayContaining(['reads:stark.item.view', 'reads:stark.pos_order.view']),
    );
    await expect(t.xy().plugins.callToken({ name: 'stark' })).rejects.toMatchObject({
      status: 403,
      code: 'READ_NOT_APPROVED',
    });

    // Acme's owner approves; Globex's has not.
    await t.owner().plugins.install({ name: 'xy' });
    expect((await xyListing())?.needsApproval).toBe(false);
    expect(await t.xy().plugins.callToken({ name: 'stark' })).toMatchObject({
      apiUrl: starkUrl,
      // stark doesn't declare stark.pos_order.view, so the token leaves it out.
      permissions: ['stark.item.view'],
    });
    expect((await xyListing(t.other()))?.needsApproval).toBe(true);
    await expect(t.xy(t.ids.otherOrg).plugins.callToken({ name: 'stark' })).rejects.toMatchObject({
      code: 'READ_NOT_APPROVED',
    });
  });

  it("reads the other plugin's API through the SDK as a member with the approved permissions", async () => {
    const core = xyCore();

    const response = await core.fetchPlugin(t.ids.org, 'stark', '/v1/items/d1', {
      headers: { accept: 'application/json' },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      path: '/api/v1/items/d1',
      orgId: t.ids.org,
      userId: 'plugin:xy',
      plugin: 'xy',
      permissions: ['stark.item.view'],
      canView: true,
      canManage: false,
      canChange: true,
    });

    // Not approved in Globex: a typed error, and no request reaches stark.
    const refused = await core
      .fetchPlugin(t.ids.otherOrg, 'stark', '/v1/items/d1')
      .catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(PluginCallError);
    expect(refused).toMatchObject({ status: 403, code: 'READ_NOT_APPROVED' });
  });

  it('issues a token only the other plugin accepts, and only for a plugin call', async () => {
    const { token } = await t.xy().plugins.callToken({ name: 'stark' });
    const coreUrl = t.url('');

    expect(await verifyPluginCall(token, { coreUrl, plugin: 'stark' })).toMatchObject({
      orgId: t.ids.org,
      role: 'plugin',
    });
    await expect(verifyPluginCall(token, { coreUrl, plugin: 'cyberdyne' })).rejects.toThrow(
      'unexpected "aud" claim value',
    );
    await expect(verifyPluginSession(token, { coreUrl, plugin: 'stark' })).rejects.toThrow(
      'unexpected "typ" JWT header value',
    );
    await expect(t.client(token).customers.list({})).rejects.toMatchObject({ status: 401 });

    // A member's session for stark is not a plugin call.
    const session = await t.member().plugins.session({ name: 'stark' });

    await expect(verifyPluginCall(session.token, { coreUrl, plugin: 'stark' })).rejects.toThrow(
      'unexpected "typ" JWT header value',
    );
  });

  it('refuses a plugin that is not installed here, or has no API', async () => {
    await expect(t.xy().plugins.callToken({ name: 'cyberdyne' })).rejects.toMatchObject({
      status: 400,
      code: 'PLUGIN_NOT_INSTALLED',
    });
    await expect(t.xy().plugins.callToken({ name: 'xy' })).rejects.toMatchObject({
      code: 'READ_NOT_APPROVED',
    });

    await t.owner().plugins.uninstall({ name: 'stark' });
    await expect(xyCore().fetchPlugin(t.ids.org, 'stark', '/v1/items/d1')).rejects.toMatchObject({
      status: 400,
      code: 'PLUGIN_NOT_INSTALLED',
    });
    await t.owner().plugins.install({ name: 'stark' });

    await registerStark({ api: undefined });
    await expect(t.xy().plugins.callToken({ name: 'stark' })).rejects.toMatchObject({
      status: 502,
      code: 'PLUGIN_UNREACHABLE',
    });
  });
});
