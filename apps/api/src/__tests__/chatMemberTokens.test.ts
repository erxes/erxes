import { CHAT_NOTIFIED_EVENT } from '@erxes/core-contract';
import { events, newId, pluginInstallations, users } from '@erxes/core-db';
import { and, eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe("a plugin's app chatting as a member", () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const appOnly = newId();

  const grant = (grantedScopes: string[]) =>
    adminDb()
      .update(pluginInstallations)
      .set({ grantedScopes })
      .where(and(eq(pluginInstallations.orgId, t.ids.org), eq(pluginInstallations.plugin, 'hr')));

  const tokenFor = async (userId: string) => (await t.hr().plugins.memberToken({ userId })).token;

  /** A raw call with a member chat token: the status and error code it answers with. */
  const raw = async (token: string, path: string, method = 'GET') => {
    const response = await fetch(t.url(`/core/v1${path}`), { method, headers: t.headers(token) });
    const body: unknown = await response.json().catch(() => null);

    return {
      status: response.status,
      code: body && typeof body === 'object' && 'code' in body ? body.code : null,
    };
  };

  beforeAll(async () => {
    // A member HR keeps on the team who never signs in to erxes: the app is how they chat.
    await adminDb().insert(users).values({
      id: appOnly,
      orgId: t.ids.org,
      email: 'driver@acme.mn',
      role: 'member',
      status: 'active',
      canSignIn: false,
    });
  });

  it('needs chat:members', async () => {
    await grant([]);

    await expect(t.hr().plugins.memberToken({ userId: t.ids.member })).rejects.toMatchObject({
      status: 403,
    });
  });

  it('chats as the member, members who never sign in too', async () => {
    await grant(['chat:members']);

    const member = t.client(await tokenFor(t.ids.member));
    const general = (await member.chat.channels({})).data.find((channel) => channel.isDefault);

    if (!general) throw new Error('no default channel');

    const sent = await member.chatMessages.send({ channelId: general.id, body: 'Сайн байна уу' });

    expect(sent.userId).toBe(t.ids.member);

    // The driver has never opened chat, and is there to pick.
    const people = (await member.chat.people({})).data.map((person) => person.id);

    expect(people).toEqual(expect.arrayContaining([appOnly, t.ids.member]));
    expect(people).not.toContain(t.ids.disabled);
    expect(people).not.toContain(t.ids.otherOwner);

    const driver = t.client(await tokenFor(appOnly));
    const direct = await driver.chat.openDirect({ userIds: [t.ids.member] });

    await driver.chatMessages.send({ channelId: direct.id, body: 'Замдаа явж байна' });

    const seen = await t.member().chatMessages.list({ channelId: direct.id });

    expect(seen.data.map((message) => [message.userId, message.body])).toEqual([
      [appOnly, 'Замдаа явж байна'],
    ]);
  });

  it('opens chat and nothing else', async () => {
    await grant(['chat:members']);

    const token = await tokenFor(t.ids.member);

    expect(await raw(token, '/chat/channels')).toMatchObject({ status: 200 });

    const stop = new AbortController();

    const stream = await fetch(t.url('/core/v1/stream'), {
      headers: t.headers(token),
      signal: stop.signal,
    });

    expect([stream.status, stream.headers.get('content-type')]).toEqual([
      200,
      'text/event-stream; charset=utf-8',
    ]);

    stop.abort();

    expect(await raw(token, '/chat/categories')).toMatchObject({ status: 200 });
    // A message's files open by id; deleting one, or the organisation's file settings, don't.
    expect(await raw(token, `/files/${newId()}`)).toMatchObject({ status: 404 });
    expect(await raw(token, `/files/${newId()}`, 'DELETE')).toEqual({
      status: 403,
      code: 'MEMBERS_ONLY',
    });
    expect(await raw(token, '/settings/files')).toEqual({ status: 403, code: 'MEMBERS_ONLY' });

    expect(await raw(token, '/users')).toEqual({ status: 403, code: 'MEMBERS_ONLY' });
    expect(await raw(token, '/chat/bridges')).toEqual({ status: 403, code: 'MEMBERS_ONLY' });
    expect(await raw(token, '/chat/settings')).toEqual({ status: 403, code: 'MEMBERS_ONLY' });
  });

  it('tells the apps who a mention or a direct message notified, never the words', async () => {
    await grant(['chat:members']);

    const member = t.client(await tokenFor(t.ids.member));
    const general = (await member.chat.channels({})).data.find((channel) => channel.isDefault);

    if (!general) throw new Error('no default channel');

    // Opening chat puts them in the default channel, where they can be mentioned.
    await t.client(await tokenFor(appOnly)).chat.channels({});

    const mention = await member.chatMessages.send({
      channelId: general.id,
      body: 'Ачаа ирлээ',
      mentions: [appOnly],
    });

    const direct = await member.chat.openDirect({ userIds: [appOnly] });
    const message = await member.chatMessages.send({ channelId: direct.id, body: 'Хаана байна?' });

    const told = await adminDb()
      .select({ entityId: events.entityId, payload: events.payload })
      .from(events)
      .where(and(eq(events.orgId, t.ids.org), eq(events.type, CHAT_NOTIFIED_EVENT)));

    expect(told).toEqual(
      expect.arrayContaining([
        {
          entityId: mention.id,
          payload: {
            kind: 'mentioned',
            userIds: [appOnly],
            channelId: general.id,
            threadId: null,
            messageId: mention.id,
          },
        },
        {
          entityId: message.id,
          payload: {
            kind: 'direct',
            userIds: [appOnly],
            channelId: direct.id,
            threadId: null,
            messageId: message.id,
          },
        },
      ]),
    );
  });

  it("gives no token for a disabled member or another organisation's", async () => {
    await grant(['chat:members']);

    await expect(t.hr().plugins.memberToken({ userId: t.ids.disabled })).rejects.toMatchObject({
      status: 404,
    });
    await expect(t.hr().plugins.memberToken({ userId: t.ids.otherOwner })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('stops when the scope goes or the member signs out everywhere', async () => {
    await grant(['chat:members']);

    const token = await tokenFor(t.ids.member);

    await grant([]);
    expect(await raw(token, '/chat/channels')).toMatchObject({ status: 401 });

    await grant(['chat:members']);
    expect(await raw(token, '/chat/channels')).toMatchObject({ status: 200 });

    await adminDb()
      .update(users)
      .set({ sessionVersion: sql`${users.sessionVersion} + 1` })
      .where(eq(users.id, t.ids.member));
    expect(await raw(token, '/chat/channels')).toMatchObject({ status: 401 });
  });
});
