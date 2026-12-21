import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useDiscordBridge } from './discordBridge';
import { settle } from './settle';

describe('Discord threads over a bridge', { timeout: 180_000 }, () => {
  useTestDatabase();

  const { t, discord, gateway, bridged, arrive, say, messages, idOf, replies } = useDiscordBridge();

  const tell = async (input: { channelId: string; body: string; threadId?: string }) => {
    const sent = await t.owner().chatMessages.send(input);

    await settle();

    return sent;
  };

  it('keeps thread messages and native replies under the message they answer', async () => {
    const { channelId, external } = await bridged([], null);
    const root = await say(external, 'Discord root');

    discord.threads.set(root, { parent: external, name: 'Discord root' });
    gateway.dispatch('THREAD_CREATE', { id: root, parent_id: external });
    await say(root, 'Tracked thread');
    await say(external, 'Native reply', { replyTo: root });

    const untracked = await say(external, 'Second root');

    await say(untracked, 'Untracked thread');

    expect(await replies(await idOf(channelId, 'Discord root'))).toEqual([
      'Tracked thread',
      'Native reply',
    ]);
    expect(await replies(await idOf(channelId, 'Second root'))).toEqual(['Untracked thread']);

    const kickoff = await tell({ channelId, body: 'Kickoff' });
    const posted = discord.posts.at(-1)?.id ?? '';

    await say(external, 'On it', { replyTo: posted });
    await say(posted, 'In its thread');

    expect(await replies(kickoff.id)).toEqual(['On it', 'In its thread']);
    expect((await messages(channelId)).map((message) => message.body).toSorted()).toEqual([
      'Discord root',
      'Kickoff',
      'Second root',
    ]);
  });

  it('answers in a Discord thread that is older than the bridge', async () => {
    const { channelId, external } = await bridged([], null);
    const listed = discord.nextId();
    const deleted = discord.nextId();

    discord.threads.set(listed, { parent: external, name: 'Old plans' });
    gateway.dispatch('GUILD_CREATE', {
      id: '1',
      threads: [
        { id: listed, parent_id: external },
        { id: deleted, parent_id: external },
      ],
    });
    gateway.dispatch('THREAD_DELETE', { id: deleted });

    await say(listed, 'Still on?');
    await say(listed, 'Anyone?');
    await say(deleted, 'From a thread that is gone');

    const rootId = await idOf(channelId, 'Still on?');

    await tell({ channelId, body: 'Yes, Friday', threadId: rootId });

    expect(await replies(rootId)).toEqual(['Anyone?', 'Yes, Friday']);
    expect((await messages(channelId)).map((message) => message.body)).toEqual(['Still on?']);
    expect(discord.posts.at(-1)).toMatchObject({ in: listed, content: 'Yes, Friday' });
  });

  it('follows edits and deletes made inside a Discord thread', async () => {
    const { channelId, external } = await bridged([], null);
    const root = await say(external, 'Root');

    gateway.dispatch('THREAD_LIST_SYNC', { threads: [{ id: root, parent_id: external }] });

    const reply = await say(root, 'Draft');
    const rootId = await idOf(channelId, 'Root');

    await arrive('MESSAGE_UPDATE', {
      id: reply,
      channel_id: root,
      content: 'Final',
      edited_timestamp: '2026-12-21T00:00:00Z',
    });

    expect(await replies(rootId)).toEqual(['Final']);

    await arrive('MESSAGE_DELETE', { id: reply, channel_id: root });

    expect(await replies(rootId)).toEqual([]);
  });

  it('uses a thread people already opened on the message', async () => {
    const { channelId, external } = await bridged([], null);
    const root = await say(external, 'Lunch?');

    discord.threads.set(root, { parent: external, name: 'Lunch' });
    await tell({ channelId, body: 'At noon', threadId: await idOf(channelId, 'Lunch?') });

    expect(discord.posts.at(-1)).toMatchObject({ in: root, content: 'At noon' });
  });

  it('quotes in the channel when the bot may not make threads', async () => {
    const { channelId, external } = await bridged([], null);

    discord.withoutThreads.add(external);
    await say(external, 'Is it shipped?');

    const reply = await tell({
      channelId,
      body: 'Yes',
      threadId: await idOf(channelId, 'Is it shipped?'),
    });

    const posted = discord.posts.at(-1);

    expect(posted).toMatchObject({ in: external, content: '> Is it shipped?\nYes' });

    await t.owner().chatMessages.edit({ id: reply.id, body: 'Yes, today' });
    await settle();

    expect(posted?.content).toBe('> Is it shipped?\nYes, today');

    const { data } = await t.owner().chatBridges.list({ channelId });

    expect(data.map((bridge) => bridge.status)).toEqual(['active']);
  });

  it('carries an edit and a delete to the copy inside the thread', async () => {
    const { channelId, external } = await bridged([], null);
    const root = await say(external, 'Question');
    const theirs = await say(root, 'More detail');
    const threadId = await idOf(channelId, 'Question');
    const reply = await tell({ channelId, body: 'Answer', threadId });
    const posted = discord.posts.at(-1);
    const copy = `/webhooks/${external}/hook-token/messages/${posted?.id}?thread_id=${root}`;

    expect(posted?.in).toBe(root);

    await t.owner().chatMessages.edit({ id: reply.id, body: 'Better answer' });
    await settle();

    expect(posted?.content).toBe('Better answer');

    await t.owner().chatMessages.remove({ id: reply.id });
    await settle();

    expect(discord.posts).not.toContain(posted);
    expect(discord.calls.filter((call) => call.includes(copy))).toEqual([
      `PATCH ${copy}`,
      `DELETE ${copy}`,
    ]);

    const thread = await t.owner().chatMessages.thread({ id: threadId });

    await t.owner().chatMessages.remove({ id: thread.replies[0]?.id ?? '' });
    await settle();

    expect(discord.messages.has(theirs)).toBe(false);
    expect(discord.messages.has(root)).toBe(true);
  });
});
