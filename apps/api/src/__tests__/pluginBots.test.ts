import { BotNotification } from '@erxes/core-contract';
import {
  newId,
  pluginInstallations,
  plugins,
  type StoredPluginManifest,
  users,
} from '@erxes/core-db';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';
import { pluginApi } from './pluginApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('plugin bots and writing on other plugins’ timelines', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const deal = { targetType: 'sales.deal', targetId: 'deal-1' };
  let hr: Awaited<ReturnType<typeof pluginApi>>;
  let salesBot: string;

  const notified = (userId: string) =>
    hr.received
      .flatMap((event) =>
        event.type === 'core.notification.created' ? [BotNotification.parse(event.payload)] : [],
      )
      .filter((notice) => notice.userId === userId)
      .map((notice) => ({
        plugin: notice.plugin,
        kind: notice.kind,
        entityType: notice.entityType,
        entityId: notice.entityId,
        noteId: notice.data.noteId,
      }));

  beforeAll(async () => {
    hr = await pluginApi(t.url(''), 'hr');

    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      scopes: [
        'users:read',
        'users:write',
        'activities:write',
        'timelines:write',
        'notifications:write',
      ],
      api: { url: hr.url },
      subscriptions: ['core.notification.created'],
    });

    const sales: StoredPluginManifest = {
      title: 'Sales',
      version: '1',
      scopes: [],
      timelines: [{ type: 'sales.deal', label: 'Deal' }],
    };

    await adminDb()
      .insert(plugins)
      .values({ name: 'sales', manifest: sales })
      .onConflictDoNothing();
    await adminDb()
      .insert(pluginInstallations)
      .values({ orgId: t.ids.org, plugin: 'sales', grantedScopes: [] })
      .onConflictDoNothing();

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

  afterAll(() => hr.close());

  it('adds a bot that belongs to the plugin: on the team, no sign-in, changed only by its plugin', async () => {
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
    await expect(owner.users.disable({ id: bot.id })).rejects.toMatchObject(refused);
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
  });

  it('tells the bot’s plugin what the bot is notified of, a mention with its note', async () => {
    const owner = t.owner();
    const bot = await t.hr().users.add({ fullName: 'Scout', bot: true });
    const customer = await owner.customers.create({ firstName: 'Bold' });

    const note = await owner.activities.addNote({
      targetType: 'customer',
      targetId: customer.id,
      body: '@Scout can you check?',
      mentions: [bot.id],
    });

    await owner.customers.update({ id: customer.id, ownerId: bot.id });
    await settle();

    const heard = notified(bot.id).toSorted((a, b) => a.kind.localeCompare(b.kind));

    expect(heard).toEqual([
      {
        plugin: 'hr',
        kind: 'core.customer.assigned',
        entityType: 'customer',
        entityId: customer.id,
        noteId: undefined,
      },
      {
        plugin: 'hr',
        kind: 'core.note.mentioned',
        entityType: 'customer',
        entityId: customer.id,
        noteId: note.id,
      },
    ]);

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

  it('writes on another plugin’s record timeline with timelines:write, while it is installed', async () => {
    const bot = await t.hr().users.add({ fullName: 'Deal helper', bot: true });

    const { activity } = await t.hr().activities.create({
      ...deal,
      type: 'hr.bot.replied',
      summary: 'Checked this deal',
      actorUserId: bot.id,
    });

    expect(activity).toMatchObject({ source: 'hr', actorKind: 'bot' });
    expect((await t.owner().activities.list(deal)).data.map((entry) => entry.summary)).toEqual([
      'Checked this deal',
    ]);
    await expect(t.other().activities.list(deal)).rejects.toMatchObject({ code: 'NO_TIMELINE' });
    await expect(
      t.hr().activities.create({
        targetType: 'ecom.order',
        targetId: 'o-1',
        type: 'hr.bot.replied',
        summary: 'No such plugin here',
      }),
    ).rejects.toMatchObject({ code: 'NO_TIMELINE' });

    await t.owner().plugins.uninstall({ name: 'sales' });
    await expect(
      t.hr().activities.create({ ...deal, type: 'hr.bot.replied', summary: 'Too late' }),
    ).rejects.toMatchObject({ code: 'NO_TIMELINE' });
  });

  it('switches the plugin’s bots off when the plugin is uninstalled', async () => {
    const bot = await t.hr().users.add({ fullName: 'Leaving', bot: true });

    await t.owner().plugins.uninstall({ name: 'hr' });

    expect(await t.owner().users.get({ id: bot.id })).toMatchObject({ status: 'disabled' });
    expect(await t.owner().users.get({ id: t.ids.member })).toMatchObject({ status: 'active' });
  });
});
