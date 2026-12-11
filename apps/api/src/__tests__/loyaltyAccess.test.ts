import { pluginInstallations } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, onTestFinished } from 'vite-plus/test';
import { rotatePluginSecret } from '~/modules/plugins/plugins.service';
import { READ_CONTACTS } from './apiKeySupport';
import { adminDb, useTestDatabase } from './db';
import { pluginApi } from './pluginApi';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';

const refused = (code: string, status = 403) => ({ status, code });

describe('who may use loyalty points', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const ids = { program: '', other: '', customer: '' };
  const owner = () => ({ ownerType: 'customer' as const, ownerId: ids.customer });
  const inClub = () => ({ ...owner(), programId: ids.program });

  /** A second plugin with these scopes only, its client for Acme. */
  const tms = async (scopes: ('loyalty:read' | 'loyalty:write' | 'customers:read')[]) => {
    const secret = await rotatePluginSecret('tms');

    const token = (org?: string) =>
      t.client().plugins.token({
        grant_type: 'client_credentials',
        client_id: 'tms',
        client_secret: secret,
        org,
      });

    await t.client((await token()).access_token).plugins.registerManifest({
      title: 'TMS',
      version: '1',
      scopes,
    });

    return t.client((await token(t.ids.org)).access_token);
  };

  beforeAll(async () => {
    ids.program = (
      await t.owner().loyaltyPrograms.create({ name: 'Club', pointValue: 100, plugins: ['hr'] })
    ).id;
    ids.other = (await t.owner().loyaltyPrograms.create({ name: 'Shop', pointValue: 1 })).id;
    ids.customer = (await t.owner().customers.create({ firstName: 'Bat' })).id;
    await t.hr().loyalty.earn({ ...inClub(), points: 100, dedupeKey: 'order:1:earn' });
  });

  it('lets members read with loyalty.view, correct with loyalty.adjust, set up with loyalty.manage', async () => {
    const member = t.member();

    // The built-in Member role sees points, and does nothing more with them.
    expect((await member.loyalty.balance(inClub())).data).toMatchObject([{ balance: 100 }]);
    expect((await member.loyaltyPrograms.list({})).data).toHaveLength(2);
    await expect(
      member.loyalty.adjust({ ...inClub(), points: 5, reason: 'Gift' }),
    ).rejects.toMatchObject({ ...refused('NOT_ALLOWED'), data: { permission: 'loyalty.adjust' } });
    await expect(member.loyalty.setTier({ ...inClub(), tier: null })).rejects.toMatchObject(
      refused('NOT_ALLOWED'),
    );
    await expect(
      member.loyaltyPrograms.create({ name: 'Mine', pointValue: 1 }),
    ).rejects.toMatchObject({ ...refused('NOT_ALLOWED'), data: { permission: 'loyalty.manage' } });
    await expect(member.loyaltyPrograms.archive({ id: ids.program })).rejects.toMatchObject(
      refused('NOT_ALLOWED'),
    );
    // Members never earn, spend or reverse: plugins do.
    await expect(
      t.owner().loyalty.earn({ ...inClub(), points: 1, dedupeKey: 'm1' }),
    ).rejects.toMatchObject(refused('PLUGIN_ONLY'));

    // A role without loyalty.view reads nothing.
    await t.owner().roles.update({ key: 'member', permissions: ['contacts.view'] });

    await expect(member.loyalty.balance(owner())).rejects.toMatchObject({
      ...refused('NOT_ALLOWED'),
      data: { permission: 'loyalty.view' },
    });
    await expect(member.loyalty.entries(owner())).rejects.toMatchObject(refused('NOT_ALLOWED'));
    await t.owner().roles.update({ key: 'member', permissions: ['contacts.view', 'loyalty.view'] });
  });

  it('lets an owner adjust with a reason, in the audit log', async () => {
    const { entry } = await t.owner().loyalty.adjust({ ...inClub(), points: -10, reason: 'Typo' });

    expect(entry).toMatchObject({
      kind: 'adjust',
      amount: -10,
      source: 'core',
      createdBy: t.ids.owner,
    });

    const audit = await t.owner().audit.list({ action: 'loyalty.adjusted' });

    expect(audit.data[0]).toMatchObject({
      actorId: t.ids.owner,
      targetType: 'customer',
      targetId: ids.customer,
      targetLabel: 'Club',
      metadata: { programId: ids.program, points: -10, reason: 'Typo', entryId: entry.id },
    });
  });

  it('lets a plugin use the programmes that name it, with loyalty:read and loyalty:write', async () => {
    const hr = t.hr();
    const shop = { ...owner(), programId: ids.other };

    expect((await hr.loyaltyPrograms.list({})).data.map((program) => program.id)).toEqual([
      ids.program,
    ]);
    expect((await hr.loyalty.balance(owner())).data.map((row) => row.programId)).toEqual([
      ids.program,
    ]);
    await expect(hr.loyalty.earn({ ...shop, points: 1, dedupeKey: 's1' })).rejects.toMatchObject(
      refused('SOURCE_NOT_ALLOWED'),
    );
    await expect(hr.loyalty.balance(shop)).rejects.toMatchObject(refused('SOURCE_NOT_ALLOWED'));
    await expect(hr.loyalty.entries(shop)).rejects.toMatchObject(refused('SOURCE_NOT_ALLOWED'));
    await expect(hr.loyalty.setTier({ ...shop, tier: null })).rejects.toMatchObject(
      refused('SOURCE_NOT_ALLOWED'),
    );
    // Plugins never adjust or set programmes up.
    await expect(
      hr.loyalty.adjust({ ...inClub(), points: 1, reason: 'Gift' }),
    ).rejects.toMatchObject(refused('MEMBERS_ONLY'));
    await expect(hr.loyaltyPrograms.create({ name: 'Mine', pointValue: 1 })).rejects.toMatchObject(
      refused('MEMBERS_ONLY'),
    );

    // Named there, it reads and writes the programme; its entries list the ones it may see.
    await t.owner().loyaltyPrograms.update({ id: ids.other, plugins: ['hr'] });
    await hr.loyalty.earn({ ...shop, points: 3, dedupeKey: 's1' });
    expect((await hr.loyalty.entries(owner())).data.map((entry) => entry.amount)).toEqual([
      3, -10, 100,
    ]);
  });

  it('asks a plugin for each scope: loyalty:read to read, loyalty:write to write', async () => {
    const reader = await tms(['loyalty:read']);

    await t.owner().loyaltyPrograms.update({ id: ids.program, plugins: ['hr', 'tms'] });
    expect((await reader.loyalty.balance(inClub())).data).toMatchObject([{ balance: 90 }]);
    await expect(
      reader.loyalty.spend({ ...inClub(), points: 1, dedupeKey: 't1' }),
    ).rejects.toMatchObject(refused('SCOPE_REQUIRED'));

    const neither = await tms(['customers:read']);

    await expect(neither.loyalty.balance(inClub())).rejects.toMatchObject(
      refused('SCOPE_REQUIRED'),
    );
    await expect(neither.loyaltyPrograms.list({})).rejects.toMatchObject(refused('SCOPE_REQUIRED'));
  });

  it('tells core.loyalty.changed to the plugins its programme names, with loyalty:read', async () => {
    /** A plugin with its own API, subscribed to loyalty changes, installed with these scopes. */
    const listening = async (name: string, scopes: ('events:read' | 'loyalty:read')[]) => {
      const api = await pluginApi(t.url(''), name);

      onTestFinished(api.close);

      const secret = await rotatePluginSecret(name);

      const token = async (org?: string) =>
        (
          await t.client().plugins.token({
            grant_type: 'client_credentials',
            client_id: name,
            client_secret: secret,
            org,
          })
        ).access_token;

      await t.client(await token()).plugins.registerManifest({
        title: name,
        version: '1',
        api: { url: api.url },
        scopes,
        subscriptions: ['core.loyalty.changed'],
      });
      await token(t.ids.org);
      // Exactly these scopes, as an owner granted them.
      await adminDb()
        .update(pluginInstallations)
        .set({ grantedScopes: scopes })
        .where(and(eq(pluginInstallations.plugin, name), eq(pluginInstallations.orgId, t.ids.org)));

      return () => api.received.filter((event) => event.type === 'core.loyalty.changed');
    };

    const outsider = await listening('crm', ['events:read']);
    const named = await listening('shop', ['loyalty:read']);
    const unnamed = await listening('pos', ['loyalty:read']);

    const program = await t.owner().loyaltyPrograms.create({
      name: 'Shop club',
      pointValue: 1,
      plugins: ['hr', 'shop'],
    });

    await t.hr().loyalty.earn({
      programId: program.id,
      ...owner(),
      points: 100,
      dedupeKey: 'shop:1:earn',
      note: 'Order #1',
    });
    await settle();

    expect(named()).toMatchObject([{ payload: { programId: program.id, balance: 100 } }]);
    expect(outsider()).toEqual([]);
    expect(unnamed()).toEqual([]);
  });

  it('keeps API keys out', async () => {
    const { key } = await t
      .owner()
      .apiKeys.create({ ...READ_CONTACTS, name: 'Data', lifetimeDays: 30 });

    await expect(t.client(key).loyalty.balance(owner())).rejects.toMatchObject(
      refused('KEY_NOT_ALLOWED'),
    );
  });

  it('shows another organisation nothing of this one', async () => {
    const other: CoreClient = t.other();

    expect((await other.loyaltyPrograms.list({ includeArchived: true })).data).toEqual([]);
    await expect(other.loyalty.balance(inClub())).rejects.toMatchObject(refused('NOT_FOUND', 404));
    expect((await other.loyalty.balance(owner())).data).toEqual([]);
    expect((await other.loyalty.entries(owner())).data).toEqual([]);
    await expect(
      other.loyalty.adjust({ ...inClub(), points: 1, reason: 'x' }),
    ).rejects.toMatchObject(refused('NOT_FOUND', 404));
    await expect(other.loyaltyPrograms.archive({ id: ids.program })).rejects.toMatchObject(
      refused('NOT_FOUND', 404),
    );
    // The plugin in the other organisation finds neither the programme nor the earn's key.
    await expect(
      t.hr(t.ids.otherOrg).loyalty.earn({ ...inClub(), points: 1, dedupeKey: 'x1' }),
    ).rejects.toMatchObject(refused('NOT_FOUND', 404));
    await expect(
      t.hr(t.ids.otherOrg).loyalty.reverse({ reverses: 'order:1:earn', dedupeKey: 'x2' }),
    ).rejects.toMatchObject(refused('NOT_FOUND', 404));

    // Its own programme can't name Acme's customer as an owner: 404.
    const theirs = await other.loyaltyPrograms.create({ name: 'Theirs', pointValue: 1 });

    await expect(
      other.loyalty.adjust({ ...owner(), programId: theirs.id, points: 1, reason: 'x' }),
    ).rejects.toMatchObject(refused('NOT_FOUND', 404));
  });
});
