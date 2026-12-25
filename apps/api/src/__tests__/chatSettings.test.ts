import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('chat settings', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it('starts with every AI employee answering and messages kept', async () => {
    expect(await t.member().chat.settings()).toEqual({ agentIds: null, retentionDays: null });
  });

  it('lets only chat.manage change them, for its own organisation', async () => {
    await expect(t.member().chat.updateSettings({ retentionDays: 90 })).rejects.toMatchObject({
      status: 403,
    });

    await t.owner().chat.updateSettings({ retentionDays: 90, agentIds: [] });

    expect(await t.member().chat.settings()).toEqual({ agentIds: [], retentionDays: 90 });
    expect(await t.other().chat.settings()).toEqual({ agentIds: null, retentionDays: null });

    await t.owner().chat.updateSettings({ retentionDays: null, agentIds: null });

    expect(await t.owner().chat.settings()).toEqual({ agentIds: null, retentionDays: null });
  });

  it('makes another public channel the default, which members join when they open chat', async () => {
    const lobby = await t.owner().chat.create({ name: 'lobby', memberIds: [t.ids.member] });
    const hush = await t.owner().chat.create({ name: 'hush', visibility: 'private' });

    await expect(t.owner().chat.update({ id: hush.id, isDefault: true })).rejects.toMatchObject({
      status: 409,
      code: 'DEFAULT_CHANNEL',
    });

    // A channel's own admin without chat.manage can't.
    await t.owner().chat.updateMember({ id: lobby.id, userId: t.ids.member, role: 'admin' });
    await expect(t.member().chat.update({ id: lobby.id, isDefault: true })).rejects.toMatchObject({
      status: 403,
    });

    await t.owner().chat.update({ id: lobby.id, isDefault: true });

    const { data } = await t.member().chat.channels({});

    expect(data.filter((channel) => channel.isDefault).map((channel) => channel.id)).toEqual([
      lobby.id,
    ]);
  });
});
