import { newId, users } from '@erxes/core-db';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const A_MONTH = 30 * 24 * 60 * 60 * 1000;

describe('chat groups and a member’s own view of a conversation', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const third = newId();
  const thirdMember = () => t.client({ user: third, org: t.ids.org });

  beforeAll(async () => {
    await adminDb().insert(users).values({
      id: third,
      orgId: t.ids.org,
      email: 'third@acme.mn',
      fullName: 'Third Person',
      role: 'member',
      status: 'active',
    });
  });

  const upload = async (name: string, contentType: string) => {
    const bytes = Buffer.from(name);

    const started = await t.owner().files.createUpload({ name, contentType, size: bytes.length });

    await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body: new Uint8Array(bytes),
    });
    await t.owner().files.complete({ id: started.file.id });

    return started.file.id;
  };

  const newGroup = (name: string, userIds = [t.ids.member, third]) =>
    t.owner().chat.createGroup({ name, userIds });

  it('makes several named groups of the same people, seen by nobody else', async () => {
    const lunch = await newGroup('Lunch');
    const trip = await newGroup('Trip', [t.ids.member]);
    const again = await newGroup('Lunch');

    expect(lunch).toMatchObject({
      kind: 'group',
      name: 'Lunch',
      visibility: 'private',
      memberCount: 3,
      membership: { role: 'owner' },
    });
    expect(again.id).not.toBe(lunch.id);

    await expect(thirdMember().chat.channel({ id: trip.id })).rejects.toMatchObject({
      status: 404,
    });
    await expect(t.other().chat.channel({ id: lunch.id })).rejects.toMatchObject({ status: 404 });
    await expect(newGroup('Outside', [t.ids.otherOwner])).rejects.toMatchObject({ status: 404 });
  });

  it('lets anyone in a group rename it, but not open it to the team', async () => {
    const group = await newGroup('Plan');
    const photoFileId = await upload('team.png', 'image/png');
    const renamed = await t.member().chat.update({ id: group.id, name: 'Plan B', photoFileId });

    expect(renamed).toMatchObject({ name: 'Plan B', photoFileId });
    await expect(
      t.member().chat.update({ id: group.id, visibility: 'public' }),
    ).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });

    const notes = await upload('notes.txt', 'text/plain');

    await expect(
      t.member().chat.update({ id: group.id, photoFileId: notes }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('starts a new conversation for the same people once a group’s people changed', async () => {
    const opened = await t.owner().chat.openDirect({ userIds: [t.ids.member, third] });

    await t.owner().chat.removeMember({ id: opened.id, userId: third });

    const again = await t.owner().chat.openDirect({ userIds: [t.ids.member, third] });

    expect(again.id).not.toBe(opened.id);
    expect(await t.owner().chat.channel({ id: opened.id })).toMatchObject({ memberCount: 2 });
  });

  it('hands a group on when its owner leaves, and deletes it after the last one', async () => {
    const group = await newGroup('Relay', [t.ids.member]);

    await t.owner().chat.leave({ id: group.id, silent: true });

    const left = await t.member().chat.members({ id: group.id });
    const lines = await t.member().chatMessages.list({ channelId: group.id });

    expect(left.data).toMatchObject([{ userId: t.ids.member, role: 'owner' }]);
    expect(lines.data.map((line) => line.body)).toEqual(['created']);

    await t.member().chat.leave({ id: group.id });
    await expect(t.member().chat.channel({ id: group.id })).rejects.toMatchObject({ status: 404 });
  });

  it('quotes the message an answer is to, and shows the newest one in the list', async () => {
    const group = await newGroup('Replies');
    const asked = await t.owner().chatMessages.send({ channelId: group.id, body: 'Who is in?' });

    const answer = await t
      .member()
      .chatMessages.send({ channelId: group.id, body: 'Me', replyToId: asked.id });

    expect(answer.replyTo).toMatchObject({
      id: asked.id,
      userId: t.ids.owner,
      body: 'Who is in?',
      deleted: false,
    });

    const { data } = await t.owner().chat.channels({});

    expect(data.find((channel) => channel.id === group.id)?.lastMessage).toMatchObject({
      id: answer.id,
      body: 'Me',
      userId: t.ids.member,
    });

    const elsewhere = await newGroup('Elsewhere');

    await expect(
      t.owner().chatMessages.send({ channelId: elsewhere.id, body: 'x', replyToId: asked.id }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('clears a conversation for the member alone, and hides it until someone writes', async () => {
    const group = await newGroup('Clean slate');

    await t.owner().chatMessages.send({ channelId: group.id, body: 'zanzibar one' });

    const cleared = await t.member().chat.clear({ id: group.id, hide: true });

    expect(cleared).toMatchObject({ unreadCount: 0, lastMessage: null });
    expect((await t.member().chatMessages.list({ channelId: group.id })).data).toEqual([]);
    expect((await t.member().chatMessages.search({ query: 'zanzibar' })).data).toEqual([]);
    expect((await t.owner().chatMessages.search({ query: 'zanzibar' })).data).toHaveLength(1);

    const listed = async (hidden: boolean) =>
      (await t.member().chat.channels({ hidden })).data.some((row) => row.id === group.id);

    expect(await listed(false)).toBe(false);
    expect(await listed(true)).toBe(true);

    await t.owner().chatMessages.send({ channelId: group.id, body: 'zanzibar two' });

    expect(await listed(false)).toBe(true);
    expect(
      (await t.member().chatMessages.list({ channelId: group.id })).data.map((line) => line.body),
    ).toEqual(['zanzibar two']);
  });

  it('keeps a snoozed conversation silent, and a mark of unread until it is read', async () => {
    const group = await newGroup('Quiet', [t.ids.member]);
    const mutedUntil = new Date(Date.now() + A_MONTH).toISOString();

    const snoozed = await t.member().chat.updateMembership({
      id: group.id,
      mutedUntil,
      markedUnread: true,
    });

    expect(snoozed.membership).toMatchObject({ mutedUntil, markedUnread: true });

    const heard = async () =>
      (await t.member().notifications.list({ kind: 'core.chat.direct' })).data.filter(
        (row) => row.link === `/chat/${group.id}`,
      ).length;

    await t.owner().chatMessages.send({ channelId: group.id, body: 'psst' });
    expect(await heard()).toBe(0);

    await t.member().chat.markRead({ id: group.id });
    await t.member().chat.updateMembership({ id: group.id, mutedUntil: null });

    expect((await t.member().chat.channel({ id: group.id })).membership).toMatchObject({
      mutedUntil: null,
      markedUnread: false,
    });

    await t.owner().chatMessages.send({ channelId: group.id, body: 'hello' });
    expect(await heard()).toBe(1);
  });

  it('tells how far each member has read', async () => {
    const group = await newGroup('Seen', [t.ids.member]);
    const sent = await t.owner().chatMessages.send({ channelId: group.id, body: 'See this?' });

    await t.member().chat.markRead({ id: group.id });

    const { data } = await t.owner().chat.members({ id: group.id });
    const reader = data.find((member) => member.userId === t.ids.member);

    expect(Date.parse(reader?.lastReadAt ?? '')).toBeGreaterThanOrEqual(Date.parse(sent.createdAt));
  });

  it('lists the photos, files, voice messages and links shared, with their counts', async () => {
    const group = await newGroup('Album');
    const channelId = group.id;

    const [photo, sheet, sound] = [
      await upload('beach.png', 'image/png'),
      await upload('budget.csv', 'text/csv'),
      await upload('voice.m4a', 'audio/mp4'),
    ];

    await t.owner().chatMessages.send({ channelId, body: 'Two files', fileIds: [photo, sheet] });
    await t.owner().chatMessages.send({
      channelId,
      body: 'See https://erxes.io/docs and (https://erxes.mn)',
    });

    const voice = await t.owner().chatMessages.send({
      channelId,
      body: 'Voice message',
      fileIds: [sound],
      voice: { seconds: 4.2, wave: [0, 40, 100] },
    });

    expect(voice.voice).toEqual({ seconds: 4.2, wave: [0, 40, 100] });
    expect(await t.member().chat.channel({ id: channelId })).toMatchObject({
      lastMessage: { voiceSeconds: 4.2, contentType: 'audio/mp4' },
    });

    expect(await t.member().chatMessages.sharedCounts({ channelId })).toEqual({
      media: 1,
      files: 1,
      voice: 1,
      links: 2,
    });

    const names = async (kind: 'media' | 'files' | 'voice' | 'links') =>
      (await t.member().chatMessages.shared({ channelId, kind })).data.map((item) => item.name);

    expect(await names('media')).toEqual(['beach.png']);
    expect(await names('files')).toEqual(['budget.csv']);
    expect(await names('voice')).toEqual(['voice.m4a']);
    expect((await names('links')).toSorted()).toEqual([
      'https://erxes.io/docs',
      'https://erxes.mn',
    ]);

    const first = await t.member().chatMessages.shared({ channelId, kind: 'links', limit: 1 });

    const second = await t.member().chatMessages.shared({
      channelId,
      kind: 'links',
      limit: 1,
      cursor: first.pageInfo.endCursor ?? '',
    });

    expect(first.data[0]?.name).not.toBe(second.data[0]?.name);
    await expect(t.other().chatMessages.shared({ channelId, kind: 'media' })).rejects.toMatchObject(
      { status: 404 },
    );
    await expect(
      t.owner().chatMessages.send({
        channelId,
        body: 'No sound',
        voice: { seconds: 1, wave: [] },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
