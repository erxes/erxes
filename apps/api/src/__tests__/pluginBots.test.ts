import { BotNotification, type PluginScope } from '@erxes/core-contract';
import {
  emailDeliveries,
  newId,
  notifications,
  pluginInstallations,
  plugins,
  type StoredPluginManifest,
  users,
} from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';
import { pluginApi } from './pluginApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

const HR_SCOPES: PluginScope[] = [
  'users:read',
  'users:write',
  'activities:write',
  'notifications:write',
];

describe('plugin bots and writing on other plugins’ timelines', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const deal = { targetType: 'sales.deal', targetId: 'deal-1' };
  const hooked: string[] = [];
  let hr: Awaited<ReturnType<typeof pluginApi>>;
  let sales: Awaited<ReturnType<typeof pluginApi>>;
  let hook: Server;
  let hookUrl = '';
  let salesBot: string;

  const registerHr = async (scopes: PluginScope[]) =>
    t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes,
      api: { url: hr.url },
      subscriptions: ['core.notification.created'],
      timelines: [{ type: 'hr.employee', label: 'Employee' }],
    });

  const notified = (userId: string) =>
    hr.received.flatMap((event) =>
      event.type === 'core.notification.created' && event.payload.userId === userId
        ? [BotNotification.strict().parse(event.payload)]
        : [],
    );

  beforeAll(async () => {
    hr = await pluginApi(t.url(''), 'hr');
    sales = await pluginApi(t.url(''), 'sales');
    hook = createServer((req, res) => {
      let body = '';

      req.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      req.on('end', () => {
        hooked.push(z.object({ type: z.string() }).parse(JSON.parse(body)).type);
        res.end('ok');
      });
    }).listen(0);
    await once(hook, 'listening');

    const address = hook.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    hookUrl = `http://127.0.0.1:${address.port}/hook`;

    await registerHr([...HR_SCOPES, 'timelines:write']);

    const salesManifest: StoredPluginManifest = {
      title: 'Sales',
      version: '1',
      scopes: ['events:read'],
      api: { url: sales.url },
      subscriptions: ['*'],
      timelines: [{ type: 'sales.deal', label: 'Deal' }],
    };

    await adminDb().insert(plugins).values({ name: 'sales', manifest: salesManifest });
    await adminDb()
      .insert(pluginInstallations)
      .values({ orgId: t.ids.org, plugin: 'sales', grantedScopes: ['events:read'] });

    salesBot = newId();
    await adminDb().insert(users).values({
      id: salesBot,
      orgId: t.ids.org,
      fullName: 'Sales bot',
      status: 'active',
      canSignIn: false,
      kind: 'bot',
      plugin: 'sales',
    });
  });

  afterAll(async () => {
    await Promise.all([hr.close(), sales.close()]);
    await new Promise<void>((resolve) => hook.close(() => resolve()));
  });

  it('adds a bot its plugin edits and people switch off and on', async () => {
    const owner = t.owner();
    const bot = await t.hr().users.add({ fullName: 'Helper', bot: true });

    expect(bot).toMatchObject({
      kind: 'bot',
      plugin: 'hr',
      canSignIn: false,
      role: 'member',
      status: 'active',
    });
    expect((await owner.users.list({})).data.map((user) => user.id)).toContain(bot.id);
    expect((await t.other().users.list({})).data.map((user) => user.id)).not.toContain(bot.id);
    expect((await t.hr().users.list({})).data.map((user) => user.id)).not.toContain(bot.id);
    expect((await t.hr().users.list({ kind: 'bot' })).data.map((user) => user.id)).toEqual(
      expect.arrayContaining([bot.id, salesBot]),
    );
    expect((await t.hr().users.update({ id: bot.id, fullName: 'Helper bot' })).fullName).toBe(
      'Helper bot',
    );

    const refused = { status: 403, code: 'NOT_ALLOWED' };

    await expect(owner.users.update({ id: bot.id, fullName: 'Taken over' })).rejects.toMatchObject(
      refused,
    );
    await expect(owner.users.update({ id: bot.id, role: 'admin' })).rejects.toMatchObject(refused);
    await expect(
      owner.users.allowSignIn({ id: bot.id, email: 'bot@acme.mn' }),
    ).rejects.toMatchObject(refused);
    await expect(
      owner.users.setPassword({ id: bot.id, password: 'Strong-pass-123' }),
    ).rejects.toMatchObject(refused);
    await expect(owner.users.add({ fullName: 'Fake bot', bot: true })).rejects.toMatchObject(
      refused,
    );
    await expect(t.hr().users.disable({ id: salesBot })).rejects.toMatchObject(refused);

    expect((await owner.users.disable({ id: bot.id })).status).toBe('disabled');
    await expect(t.hr().users.enable({ id: bot.id })).rejects.toMatchObject(refused);
    expect((await owner.users.enable({ id: bot.id })).status).toBe('active');
  });

  it('tells only the bot’s plugin the kind and the record, and a mention its note', async () => {
    const owner = t.owner();

    const bot = await t.hr().users.add({
      fullName: 'Scout',
      email: 'scout@acme.mn',
      bot: true,
    });

    const customer = await owner.customers.create({ firstName: 'Bold' });

    await owner.webhooks.create({ url: hookUrl, eventTypes: ['*'] });

    const note = await owner.activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: '@Scout can you check?',
      mentions: [bot.id, t.ids.member],
    });

    await owner.customers.update({ id: customer.id, ownerId: bot.id });
    await t.hr().activities.create({
      targetType: 'customer',
      targetId: customer.id,
      type: 'hr.leave.approved',
      summary: 'Leave approved for Bold',
      data: { days: 3 },
    });
    await settle();

    const record = { entityType: 'customer', entityId: customer.id, agentKeyId: null };
    const from = { userId: bot.id, plugin: 'hr', actorType: 'user', actorId: t.ids.owner };

    expect(notified(bot.id).toSorted((a, b) => a.kind.localeCompare(b.kind))).toEqual([
      {
        ...from,
        ...record,
        kind: 'core.customer.assigned',
        title: 'A customer was assigned to you',
        noteId: null,
        noteBody: null,
      },
      {
        ...from,
        ...record,
        kind: 'core.note.mentioned',
        title: 'You were mentioned in a note on Bold',
        noteId: note.id,
        noteBody: '@Scout can you check?',
      },
      {
        ...from,
        ...record,
        kind: 'hr.leave.approved',
        title: 'Leave approved for Bold',
        actorType: 'plugin',
        actorId: 'hr',
        noteId: null,
        noteBody: null,
      },
    ]);
    expect(sales.received.map((event) => event.type)).not.toContain('core.notification.created');
    expect(hooked).toContain('core.customer.created');
    expect(hooked).not.toContain('core.notification.created');

    expect(
      await adminDb().select().from(notifications).where(eq(notifications.userId, bot.id)),
    ).toEqual([]);
    expect(
      await adminDb().select().from(emailDeliveries).where(eq(emailDeliveries.to, 'scout@acme.mn')),
    ).toEqual([]);
    expect(
      await adminDb()
        .select({ kind: notifications.kind })
        .from(notifications)
        .where(eq(notifications.userId, t.ids.member)),
    ).toEqual([{ kind: 'core.note.mentioned' }]);

    await t.hr().activities.create({
      targetType: 'customer',
      targetId: customer.id,
      type: 'hr.bot.replied',
      summary: 'On it',
      actorUserId: bot.id,
    });

    const [reply] = (
      await owner.activities.list({
        targetType: 'customer',
        targetId: customer.id,
        kind: 'plugins',
      })
    ).data;

    expect(reply).toMatchObject({ summary: 'On it', actorId: bot.id, actorKind: 'bot' });
    await expect(
      t.hr().activities.create({
        targetType: 'customer',
        targetId: customer.id,
        type: 'hr.bot.replied',
        summary: 'As the sales bot',
        actorUserId: salesBot,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_ACTOR' });
  });

  it('writes on another plugin’s record only as itself or its bot, dated now', async () => {
    const bot = await t.hr().users.add({ fullName: 'Deal helper', bot: true });
    const entry = { ...deal, type: 'hr.bot.replied', summary: 'Checked this deal' };
    const backdated = '2020-01-01T00:00:00.000Z';
    const refused = { status: 403, code: 'NOT_ALLOWED' };

    const { activity } = await t.hr().activities.create({ ...entry, actorUserId: bot.id });

    expect(activity).toMatchObject({ source: 'hr', actorKind: 'bot' });
    expect((await t.hr().activities.create(entry)).activity).toMatchObject({ actorType: 'plugin' });
    expect((await t.owner().activities.list(deal)).data.map((row) => row.summary)).toEqual([
      'Checked this deal',
      'Checked this deal',
    ]);
    await expect(t.other().activities.list(deal)).rejects.toMatchObject({ code: 'NO_TIMELINE' });

    await expect(
      t.hr().activities.create({ ...entry, actorUserId: t.ids.member }),
    ).rejects.toMatchObject(refused);
    await expect(
      t.hr().activities.create({ ...entry, occurredAt: backdated }),
    ).rejects.toMatchObject(refused);
    await expect(
      t.hr().activities.importNote({
        ...deal,
        body: 'Old note',
        authorId: t.ids.member,
        createdAt: backdated,
        dedupeKey: 'old-1',
      }),
    ).rejects.toMatchObject(refused);

    const own = await t.hr().activities.importNote({
      targetType: 'hr.employee',
      targetId: 'emp-1',
      body: 'Old note',
      authorId: t.ids.member,
      createdAt: backdated,
      dedupeKey: 'old-2',
    });

    expect(own.activity).toMatchObject({ actorId: t.ids.member, occurredAt: backdated });
    await expect(
      t.hr().activities.create({
        targetType: 'ecom.order',
        targetId: 'o-1',
        type: 'hr.bot.replied',
        summary: 'No such plugin here',
      }),
    ).rejects.toMatchObject({ code: 'NO_TIMELINE' });

    await t.owner().plugins.uninstall({ name: 'sales' });
    await expect(t.hr().activities.create({ ...entry, summary: 'Too late' })).rejects.toMatchObject(
      { code: 'NO_TIMELINE' },
    );
  });

  it('refuses another plugin’s record without timelines:write', async () => {
    await registerHr(HR_SCOPES);
    await t.owner().plugins.install({ name: 'hr' });

    await expect(
      t.hr().activities.create({ ...deal, type: 'hr.bot.replied', summary: 'No scope' }),
    ).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });
  });

  it('switches its bots off on uninstall and back on at reinstall, unless a person did', async () => {
    const owner = t.owner();
    const kept = await t.hr().users.add({ fullName: 'Kept', bot: true });
    const stopped = await t.hr().users.add({ fullName: 'Stopped', bot: true });

    await owner.users.disable({ id: stopped.id });
    await owner.plugins.uninstall({ name: 'hr' });

    expect(await owner.users.get({ id: kept.id })).toMatchObject({ status: 'disabled' });
    expect(await owner.users.get({ id: t.ids.member })).toMatchObject({ status: 'active' });

    await owner.plugins.install({ name: 'hr' });

    expect(await owner.users.get({ id: kept.id })).toMatchObject({ status: 'active' });
    expect(await owner.users.get({ id: stopped.id })).toMatchObject({ status: 'disabled' });
  });
});
