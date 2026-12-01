import type { ActionFields, PluginManifest, PluginScope } from '@erxes/core-contract';
import { plugins } from '@erxes/core-db';
import { createCoreClient, verifyPluginSession } from '@erxes/plugin-sdk';
import { eq, sql } from 'drizzle-orm';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { describe, expect, it, vi } from 'vite-plus/test';
import type { z } from 'zod';
import { signJwt } from '~/lib/signing';
import { rotatePluginSecret } from '~/modules/plugins/plugins.service';
import { adminDb, useTestDatabase } from './db';
import { HR_SECRET } from './plugin';
import { useTwoOrgs } from './support';

describe('plugin connection (registry, installations, tokens)', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** The token endpoint, as a plugin calls it. */
  const tokenFor = (options: { secret?: string; org?: string; clientId?: string } = {}) =>
    t.client().plugins.token({
      grant_type: 'client_credentials',
      client_id: options.clientId ?? 'xy',
      client_secret: options.secret ?? HR_SECRET,
      org: options.org ?? t.ids.org,
    });

  const scopesNow = async () => (await tokenFor()).scope?.split(' ') ?? [];

  const xyListing = async () =>
    (await t.member().plugins.list({})).data.find((plugin) => plugin.name === 'xy');

  const service = async () => t.client(await t.pluginToken());
  const leave = () => ({ userIds: [t.ids.owner], kind: 'xy.leave.requested', title: 'Leave' });

  it('issues short-lived tokens for organisations that installed the plugin, and refuses everything else', async () => {
    const token = await tokenFor();

    expect(token).toMatchObject({ token_type: 'Bearer', expires_in: 900 });
    expect(token.scope).toContain('notifications:write');

    const invalid = { code: 'INVALID_CLIENT' };

    await expect(
      tokenFor({ secret: 'wrong-secret-0123456789abcdefghijklmnopqrstu' }),
    ).rejects.toMatchObject(invalid);
    await expect(tokenFor({ clientId: 'cyberdyne' })).rejects.toMatchObject(invalid);
    await expect(tokenFor({ org: 'some-other-org' })).rejects.toMatchObject({
      code: 'NOT_INSTALLED',
    });

    // Members' tokens and plugin tokens never stand in for each other.
    await expect(
      t.owner().notifications.create({ userIds: [t.ids.owner], kind: 'xy.x.y', title: 'x' }),
    ).rejects.toMatchObject({ code: 'PLUGIN_ONLY' });
    await expect(
      t.client(token.access_token).users.invite({ email: 'new@acme.mn' }),
    ).rejects.toMatchObject({ code: 'MEMBERS_ONLY' });
  });

  it('cuts a plugin off the moment it is uninstalled, and only the owner decides', async () => {
    const xy = t.client((await tokenFor()).access_token);

    expect((await xy.notifications.create(leave())).created).toBe(1);
    await expect(t.member().plugins.uninstall({ name: 'xy' })).rejects.toMatchObject({
      status: 403,
    });
    expect(await t.owner().plugins.uninstall({ name: 'xy' })).toMatchObject({
      name: 'xy',
      installation: { status: 'disabled' },
    });
    // The token it already holds stops working at once.
    await expect(xy.notifications.create(leave())).rejects.toMatchObject({ status: 401 });
    await expect(tokenFor()).rejects.toMatchObject({ code: 'NOT_INSTALLED' });

    expect(await t.owner().plugins.install({ name: 'xy' })).toMatchObject({
      installation: { status: 'active' },
    });
    expect((await t.xy().notifications.create(leave())).created).toBe(1);

    const audit = await t.owner().audit.list({ action: 'plugin.' });

    expect(audit.data.map((entry) => entry.action)).toEqual([
      'plugin.installed',
      'plugin.uninstalled',
    ]);
  });

  it('takes a manifest from the plugin, limits tokens to the scopes it asks for, and asks the owner for new ones', async () => {
    // The organisation token can't change the manifest; the service token can't act in an organisation.
    await expect(
      t.xy().plugins.registerManifest({ title: 'XY', version: '1' }),
    ).rejects.toMatchObject({ code: 'SERVICE_TOKEN_REQUIRED' });
    await expect(
      (await service()).plugins.registerManifest({
        title: 'XY',
        version: '1',
        permissions: [{ action: 'cyberdyne.order.view', label: 'x' }],
      }),
    ).rejects.toMatchObject({ code: 'NAMESPACE_REQUIRED' });

    const manifest: z.input<typeof PluginManifest> = {
      title: 'XY',
      version: '2.0.0',
      ui: { remote: 'xy_ui', entry: 'https://xy.example.com/remoteEntry.js' },
      api: { url: 'https://xy.example.com/api' },
      scopes: ['notifications:write'],
      permissions: [{ action: 'xy.leave.approve', label: 'Approve leave' }],
      events: [
        { type: 'xy.leave.approved', label: 'Leave approved' },
        { type: 'xy.employee.hired', label: 'Employee hired', subject: 'customer' as const },
      ],
      actions: [
        {
          type: 'xy.leave.create',
          label: 'Create leave',
          fields: [
            { key: 'policy', label: 'Policy', type: 'plugin_record', recordType: 'policy' },
            {
              key: 'kind',
              label: 'Kind',
              type: 'plugin_record',
              recordType: 'leave-kind',
              dependsOn: 'policy',
            },
          ],
        },
      ],
    };

    await (await service()).plugins.registerManifest(manifest);

    // A plugin event that says what it is about starts automations about that record.
    const { triggers, actions } = await t.owner().automations.catalog({});

    expect(triggers.find((item) => item.type === 'xy.employee.hired')?.subject).toBe('customer');
    expect(triggers.find((item) => item.type === 'xy.leave.approved')?.subject).toBeNull();

    // An action input can pick the plugin's own records, narrowed by another input.
    expect(actions.find((item) => item.type === 'xy.leave.create')?.fields).toMatchObject([
      { key: 'policy', type: 'plugin_record', recordType: 'policy' },
      { key: 'kind', type: 'plugin_record', recordType: 'leave-kind', dependsOn: 'policy' },
    ]);

    // A record input names its records, and dependsOn names another input without a circle.
    const withFields = (fields: z.input<typeof ActionFields>) =>
      service().then((client) =>
        client.plugins.registerManifest({
          ...manifest,
          actions: [{ type: 'xy.leave.create', label: 'Create leave', fields }],
        }),
      );

    for (const fields of [
      [{ key: 'policy', label: 'Policy', type: 'plugin_record' as const }],
      [{ key: 'note', label: 'Note', type: 'text' as const, recordType: 'policy' }],
      [
        {
          key: 'kind',
          label: 'Kind',
          type: 'plugin_record' as const,
          recordType: 'kind',
          dependsOn: 'policy',
        },
      ],
      [
        { key: 'a', label: 'A', type: 'plugin_record' as const, recordType: 'a', dependsOn: 'b' },
        { key: 'b', label: 'B', type: 'plugin_record' as const, recordType: 'b', dependsOn: 'a' },
      ],
      [{ key: 'via', label: 'Via', type: 'connection' as const }],
    ]) {
      await expect(withFields(fields)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    }

    // Granted before (everything), now asked for less: tokens carry only notifications:write.
    const narrow = await tokenFor();

    expect(narrow.scope).toBe('notifications:write');
    await expect(
      t.client(narrow.access_token).events.publish({ events: [{ type: 'xy.leave.approved' }] }),
    ).rejects.toMatchObject({ code: 'SCOPE_REQUIRED' });

    // A version that asks for more needs the owner's approval first (pluginAutoApprove.test.ts).
    const asking = (version: string, scopes: PluginScope[]) =>
      service().then((client) => client.plugins.registerManifest({ ...manifest, version, scopes }));

    await asking('2.1.0', ['notifications:write', 'events:write', 'live:write']);
    expect(await xyListing()).toMatchObject({
      manifest: { title: 'XY', version: '2.1.0', api: { url: 'https://xy.example.com/api' } },
      installation: { status: 'active' },
      // Granted at install: everything, so nothing new needs approval here.
      needsApproval: false,
    });
    expect((await scopesNow()).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'events:write',
      'live:write',
      'notifications:write',
    ]);
  });

  it("gives a member a short token for one plugin's API, verifiable with the public keys alone", async () => {
    const session = await t.member().plugins.session({ name: 'xy' });

    expect(session.apiUrl).toBe('https://xy.example.com/api');

    const jwks = createRemoteJWKSet(new URL(t.url('/core/v1/.well-known/jwks.json')));

    const { payload, protectedHeader } = await jwtVerify(session.token, jwks, {
      issuer: 'erxes-core',
      audience: 'xy',
      typ: 'erxes-plugin-session+jwt',
    });

    expect(payload).toMatchObject({ org: t.ids.org, role: 'member' });
    expect(protectedHeader.alg).toBe('ES256');
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(300);

    // Not usable on core, nor for another plugin.
    await expect(t.client(session.token).customers.list({})).rejects.toMatchObject({ status: 401 });
    await expect(
      jwtVerify(session.token, jwks, { issuer: 'erxes-core', audience: 'cyberdyne' }),
    ).rejects.toThrow('unexpected "aud" claim value');
    await expect(t.member().plugins.session({ name: 'cyberdyne' })).rejects.toMatchObject({
      code: 'NOT_INSTALLED',
    });
  });

  it('gives members the words a manifest translates', async () => {
    const translations = { mn: { XY: 'Хүний нөөц', 'Leave approved': 'Чөлөө зөвшөөрөгдсөн' } };

    await (await service()).plugins.registerManifest({ title: 'XY', version: '1', translations });

    expect((await xyListing())?.manifest?.translations).toEqual(translations);
  });

  it('rotates the client secret with a day of overlap', async () => {
    const fresh = await rotatePluginSecret('xy');

    expect(fresh).toMatch(/^erxp_/);
    expect((await tokenFor({ secret: fresh })).access_token).toEqual(expect.any(String));
    // The old one still works until the plugin is redeployed with the new one.
    expect((await tokenFor({ secret: HR_SECRET })).access_token).toEqual(expect.any(String));

    await adminDb()
      .update(plugins)
      .set({ previousSecretExpiresAt: sql`now() - interval '1 second'` })
      .where(eq(plugins.name, 'xy'));
    await expect(tokenFor({ secret: HR_SECRET })).rejects.toMatchObject({ code: 'INVALID_CLIENT' });
  });

  it('works end to end through @erxes/plugin-sdk', async () => {
    const coreUrl = t.url('');
    const secret = await rotatePluginSecret('xy');
    const core = createCoreClient({ coreUrl, plugin: 'xy', clientSecret: secret });

    await core.registerManifest({
      title: 'XY',
      version: '3.0.0',
      scopes: ['notifications:write', 'events:write', 'live:write', 'audit:write'],
    });

    const sent = await core.forOrg(t.ids.org).notifications.create({
      userIds: [t.ids.owner],
      kind: 'xy.leave.requested',
      title: 'From the SDK',
    });

    expect(sent.created).toBe(1);
    expect(await core.signal(t.ids.org, ['leaves'])).toEqual({ ok: true });

    const { token } = await t.member().plugins.session({ name: 'xy' });

    expect(await verifyPluginSession(token, { coreUrl, plugin: 'xy' })).toMatchObject({
      orgId: t.ids.org,
      role: 'member',
    });
    await expect(verifyPluginSession(token, { coreUrl, plugin: 'cyberdyne' })).rejects.toThrow(
      'unexpected "aud" claim value',
    );

    // Signed by core but with a claim it never issues: refused, not read as Pro with full access.
    const session = {
      org: t.ids.org,
      role: 'member',
      permissions: [],
      tier: 'pro',
      access: 'full',
      saas: true,
      bundles: [],
    };

    for (const claims of [{ tier: 'enterprise' }, { access: 'admin' }, { tier: undefined }]) {
      const forged = await signJwt(
        { ...session, ...claims },
        {
          typ: 'erxes-plugin-session+jwt',
          audience: 'xy',
          subject: t.ids.member,
          expiresInSeconds: 60,
        },
      );

      await expect(verifyPluginSession(forged, { coreUrl, plugin: 'xy' })).rejects.toThrow(
        'not an erxes erxes-plugin-session+jwt token',
      );
    }
  });

  it("allows a plugin server's clock to run up to a minute ahead of core's", async () => {
    const coreUrl = t.url('');
    const { token } = await t.member().plugins.session({ name: 'xy' });
    const verify = () => verifyPluginSession(token, { coreUrl, plugin: 'xy' });
    const issued = Date.now();

    vi.useFakeTimers({ toFake: ['Date'] });

    try {
      // The token lasts 5 minutes; this server's clock says 5 minutes and 30 seconds.
      vi.setSystemTime(issued + 5.5 * 60_000);
      await expect(verify()).resolves.toMatchObject({ orgId: t.ids.org });

      vi.setSystemTime(issued + 7 * 60_000);
      await expect(verify()).rejects.toThrow('"exp" claim timestamp check failed');
    } finally {
      vi.useRealTimers();
    }
  });

  it('rides out a failed token request and core refusing its token, renewing once', async () => {
    let tokenRequests = 0;
    let firstToken = '';

    const core = createCoreClient({
      coreUrl: t.url(''),
      plugin: 'xy',
      clientSecret: await rotatePluginSecret('xy'),
      fetch: (input, init) => {
        const request = new Request(input, init);

        if (request.url.endsWith('/plugins/token')) {
          tokenRequests += 1;

          // Core restarting: the first token request fails.
          return tokenRequests === 1
            ? Promise.resolve(new Response('restarting', { status: 503 }))
            : fetch(request);
        }

        const token = request.headers.get('authorization') ?? '';

        firstToken ||= token;

        // Core no longer takes the first token, as after its signing key is replaced.
        return token === firstToken
          ? Promise.resolve(Response.json({ code: 'UNAUTHORIZED' }, { status: 401 }))
          : fetch(request);
      },
    });

    const titles = ['one', 'two', 'three', 'four', 'five'];

    const sent = await Promise.all(
      titles.map((title) =>
        core.forOrg(t.ids.org).notifications.create({
          userIds: [t.ids.owner],
          kind: 'xy.leave.requested',
          title,
        }),
      ),
    );

    // Every call went through with its body, sent a second time.
    expect(sent.map((each) => each.created)).toEqual([1, 1, 1, 1, 1]);
    // The failed request and its retry, then one new token for all five refused calls.
    expect(tokenRequests).toBe(3);
  });
});
