import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('chat categories', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it("files a member's channels and direct conversations under their own categories", async () => {
    const clients = await t.owner().chatCategories.create({ name: 'Clients' });
    const leads = await t.owner().chatCategories.create({ name: 'Team leads' });

    expect([clients.position, leads.position]).toEqual([0, 1]);

    const channel = await t.owner().chat.create({ name: 'acme-deal', memberIds: [t.ids.member] });
    const direct = await t.owner().chat.openDirect({ userIds: [t.ids.member] });

    await t.owner().chat.updateMembership({ id: channel.id, categoryId: clients.id });
    await t.owner().chat.updateMembership({ id: direct.id, categoryId: leads.id });

    const { data } = await t.owner().chat.channels({});
    const categoryOf = (id: string) => data.find((row) => row.id === id)?.membership?.categoryId;

    expect(categoryOf(channel.id)).toBe(clients.id);
    expect(categoryOf(direct.id)).toBe(leads.id);

    // The other people in it keep their own list.
    const theirs = await t.member().chat.channels({});

    expect(theirs.data.find((row) => row.id === channel.id)?.membership?.categoryId).toBeNull();

    await t.owner().chat.updateMembership({ id: direct.id, categoryId: null });

    expect(
      (await t.owner().chat.channels({})).data.find((row) => row.id === direct.id)?.membership
        ?.categoryId,
    ).toBeNull();
  });

  it('renames, folds, reorders and removes them, sending their conversations back', async () => {
    const { data: before } = await t.owner().chatCategories.list();

    expect(before.map((row) => row.name)).toEqual(['Clients', 'Team leads']);

    const [clients, leads] = before;

    if (!clients || !leads) throw new Error('two categories expected');

    await t.owner().chatCategories.update({ id: clients.id, name: 'Customers', collapsed: true });

    const reordered = await t.owner().chatCategories.reorder({ ids: [leads.id, clients.id] });

    expect(reordered.data.map((row) => [row.name, row.collapsed])).toEqual([
      ['Team leads', false],
      ['Customers', true],
    ]);

    await expect(t.owner().chatCategories.reorder({ ids: [leads.id] })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
    });

    await t.owner().chatCategories.remove({ id: clients.id });

    const { data } = await t.owner().chat.channels({});

    expect(data.find((row) => row.name === 'acme-deal')?.membership?.categoryId).toBeNull();
  });

  it("keeps each member's categories to them", async () => {
    const mine = await t.owner().chatCategories.create({ name: 'Private stuff' });

    await expect(t.owner().chatCategories.create({ name: 'private STUFF' })).rejects.toMatchObject({
      status: 409,
      code: 'TAKEN',
    });

    expect((await t.member().chatCategories.list()).data).toEqual([]);
    await expect(
      t.member().chatCategories.update({ id: mine.id, name: 'Mine now' }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(t.member().chatCategories.remove({ id: mine.id })).rejects.toMatchObject({
      status: 404,
    });

    // Nor can anyone file a conversation under someone else's category.
    const channel = await t.member().chat.create({ name: 'member-room' });

    await expect(
      t.member().chat.updateMembership({ id: channel.id, categoryId: mine.id }),
    ).rejects.toMatchObject({ status: 404 });
    expect((await t.other().chatCategories.list()).data).toEqual([]);
  });
});
