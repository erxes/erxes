import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('team chat', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it('puts everyone in the default channel on first use', async () => {
    const { data } = await t.owner().chat.channels({});
    const general = data.find((channel) => channel.isDefault);

    expect(general).toMatchObject({
      kind: 'channel',
      name: 'general',
      visibility: 'public',
      canPost: true,
      membership: { role: 'member' },
    });

    const again = await t.member().chat.channels({});

    expect(again.data.find((channel) => channel.isDefault)?.id).toBe(general?.id);
    expect(again.data.find((channel) => channel.isDefault)?.memberCount).toBe(2);

    await expect(t.member().chat.leave({ id: general?.id ?? '' })).rejects.toMatchObject({
      status: 409,
      code: 'DEFAULT_CHANNEL',
    });
  });

  it('keeps channels to their organisation', async () => {
    const channel = await t.owner().chat.create({ name: 'acme-only' });

    await expect(t.other().chat.channel({ id: channel.id })).rejects.toMatchObject({
      status: 404,
    });
    await expect(t.other().chatMessages.list({ channelId: channel.id })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('sends, threads, reacts, pins and counts unread messages', async () => {
    const channel = await t.owner().chat.create({ name: 'launch', memberIds: [t.ids.member] });

    expect(channel.membership?.role).toBe('owner');
    expect(channel.memberCount).toBe(2);

    const first = await t.owner().chatMessages.send({
      channelId: channel.id,
      body: 'Ship it on Friday?',
      mentions: [t.ids.member],
    });

    const seen = await t.member().chat.channel({ id: channel.id });

    expect(seen).toMatchObject({ unreadCount: 1, mentionCount: 1 });

    const reply = await t.member().chatMessages.send({
      channelId: channel.id,
      threadId: first.id,
      body: 'Friday works',
    });

    expect(reply.threadId).toBe(first.id);

    const thread = await t.owner().chatMessages.thread({ id: first.id });

    expect(thread.root).toMatchObject({ replyCount: 1, repliers: [{ id: t.ids.member }] });
    expect(thread.replies.map((message) => message.body)).toEqual(['Friday works']);

    const reacted = await t.member().chatMessages.react({ id: first.id, emoji: '🚀' });

    expect(reacted.reactions).toEqual([{ emoji: '🚀', userIds: [t.ids.member] }]);

    const unreacted = await t.member().chatMessages.react({ id: first.id, emoji: '🚀' });

    expect(unreacted.reactions).toEqual([]);

    await t.member().chatMessages.pin({ id: first.id, pinned: true });

    const pinned = await t.owner().chatMessages.pinned({ channelId: channel.id });

    expect(pinned.data.map((message) => message.id)).toEqual([first.id]);

    await t.member().chat.markRead({ id: channel.id });

    expect(await t.member().chat.channel({ id: channel.id })).toMatchObject({
      unreadCount: 0,
      mentionCount: 0,
    });

    const page = await t.owner().chatMessages.list({ channelId: channel.id });
    const lines = page.data.filter((message) => message.kind === 'message');

    // Replies stay in their thread.
    expect(lines.map((message) => message.body)).toEqual(['Ship it on Friday?']);

    const { data: mentions } = await t.member().notifications.list({ kind: 'core.chat.mentioned' });

    expect(mentions[0]).toMatchObject({ link: `/chat/${channel.id}` });
  });

  it('mentions only the people in the conversation, even in a public channel', async () => {
    const channel = await t.owner().chat.create({ name: 'mentions', visibility: 'public' });
    const mentions = [t.ids.member];
    const said = { channelId: channel.id, body: 'Who has the keys?', mentions };

    const about = async () => {
      const { data } = await t.member().notifications.list({ kind: 'core.chat.mentioned' });

      return data.filter((item) => item.link?.startsWith(`/chat/${channel.id}`)).length;
    };

    const outside = await t.owner().chatMessages.send(said);

    expect(outside.mentions).toEqual([]);

    const edited = await t.owner().chatMessages.edit({ id: outside.id, body: said.body, mentions });

    expect(edited.mentions).toEqual([]);
    expect(await about()).toBe(0);

    await t.owner().chat.addMembers({ id: channel.id, userIds: mentions });

    expect((await t.owner().chatMessages.send(said)).mentions).toEqual(mentions);
    expect(await about()).toBe(1);
  });

  it('lets only the writer edit and the writer or admins delete', async () => {
    const channel = await t.owner().chat.create({ name: 'edits', memberIds: [t.ids.member] });
    const said = await t.member().chatMessages.send({ channelId: channel.id, body: 'tpyo' });

    await expect(
      t.owner().chatMessages.edit({ id: said.id, body: 'typo fixed by owner' }),
    ).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });

    const edited = await t.member().chatMessages.edit({ id: said.id, body: 'typo' });

    expect(edited).toMatchObject({ body: 'typo' });
    expect(edited.editedAt).toBeTruthy();

    await t.owner().chatMessages.remove({ id: said.id });

    await expect(t.member().chatMessages.get({ id: said.id })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('restricts announcement channels to their admins, and role-limited ones to chat.manage', async () => {
    await expect(t.member().chat.create({ name: 'news', posting: 'admins' })).rejects.toMatchObject(
      { status: 403, code: 'NOT_ALLOWED' },
    );

    const news = await t.owner().chat.create({
      name: 'news',
      posting: 'admins',
      memberIds: [t.ids.member],
    });

    await expect(
      t.member().chatMessages.send({ channelId: news.id, body: 'hi all' }),
    ).rejects.toMatchObject({ status: 403, code: 'POSTING_RESTRICTED' });

    const post = await t
      .owner()
      .chatMessages.send({ channelId: news.id, body: 'Office closed Monday' });

    const reply = await t.member().chatMessages.send({
      channelId: news.id,
      threadId: post.id,
      body: 'Thanks!',
    });

    expect(reply.threadId).toBe(post.id);

    const admins = await t
      .owner()
      .chat.create({ name: 'admins', allowedRoles: ['owner', 'admin'] });

    const memberSees = await t.member().chat.browse({});

    expect(memberSees.data.map((channel) => channel.id)).not.toContain(admins.id);
    await expect(t.member().chat.join({ id: admins.id })).rejects.toMatchObject({ status: 404 });
  });

  it('hides private channels from those outside them', async () => {
    const secret = await t.owner().chat.create({ name: 'board', visibility: 'private' });

    const browse = await t.member().chat.browse({});

    expect(browse.data.map((channel) => channel.id)).not.toContain(secret.id);
    await expect(t.member().chat.channel({ id: secret.id })).rejects.toMatchObject({
      status: 404,
    });

    await t.owner().chat.addMembers({ id: secret.id, userIds: [t.ids.member] });

    expect(await t.member().chat.channel({ id: secret.id })).toMatchObject({
      membership: { role: 'member' },
      canManage: false,
    });
  });

  it('opens one direct conversation per pair of people', async () => {
    const opened = await t.owner().chat.openDirect({ userIds: [t.ids.member] });
    const again = await t.member().chat.openDirect({ userIds: [t.ids.owner] });

    expect(again.id).toBe(opened.id);
    expect(opened).toMatchObject({ kind: 'direct', people: [{ id: t.ids.member }] });

    await t.owner().chatMessages.send({ channelId: opened.id, body: 'Got a minute?' });

    const { data } = await t.member().notifications.list({ kind: 'core.chat.direct' });

    expect(data[0]).toMatchObject({ body: 'Got a minute?', link: `/chat/${opened.id}` });

    await expect(t.owner().chat.openDirect({ userIds: [t.ids.otherOwner] })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('finds messages in the conversations the caller is in', async () => {
    const channel = await t.owner().chat.create({ name: 'search-me', visibility: 'private' });

    await t
      .owner()
      .chatMessages.send({ channelId: channel.id, body: 'the quarterly budget draft' });

    const mine = await t.owner().chatMessages.search({ query: 'quarterly budget' });

    expect(mine.data.map((message) => message.body)).toContain('the quarterly budget draft');

    const theirs = await t.member().chatMessages.search({ query: 'quarterly budget' });

    expect(theirs.data).toEqual([]);
  });

  it('keeps an owner when the last one would step down', async () => {
    const channel = await t.owner().chat.create({ name: 'owners', memberIds: [t.ids.member] });

    await expect(
      t.owner().chat.updateMember({ id: channel.id, userId: t.ids.owner, role: 'member' }),
    ).rejects.toMatchObject({ status: 400 });

    await t.owner().chat.updateMember({ id: channel.id, userId: t.ids.member, role: 'owner' });
    await t.owner().chat.leave({ id: channel.id });

    expect(await t.member().chat.members({ id: channel.id })).toMatchObject({
      data: [{ userId: t.ids.member, role: 'owner' }],
    });
  });

  it('archives a channel, which then takes no messages', async () => {
    const channel = await t.owner().chat.create({ name: 'old-project' });
    const archived = await t.owner().chat.archive({ id: channel.id, archived: true });

    expect(archived.archivedAt).toBeTruthy();
    await expect(
      t.owner().chatMessages.send({ channelId: channel.id, body: 'anyone?' }),
    ).rejects.toMatchObject({ status: 409, code: 'CHANNEL_ARCHIVED' });
  });
});
