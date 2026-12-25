import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { chatCallPeople, chatCalls, newId, users } from '@erxes/core-db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { adminDb, useTestDatabase } from './db';
import { makeDue, settle } from './settle';
import { useTwoOrgs } from './support';

const Participant = z.object({ preset_name: z.string(), custom_participant_id: z.string() });

const VIDEO = 'group_call_participant';

const TWO_MINUTES_AGO = sql`now() - interval '2 minutes'`;

/** Cloudflare RealtimeKit as core uses it: meetings, their participants, and the app's presets. */
const useRealtimeKit = () => {
  const presets = new Map([[VIDEO, { view_type: 'GROUP_CALL' }]]);
  const closed: string[] = [];
  const state = { down: false, meetings: 0 };
  let server: Server;

  const answer = (method: string, path: string, body: unknown): [number, unknown] => {
    if (state.down) return [500, { error: { message: 'down' } }];

    if (method === 'POST' && path === '/meetings') {
      state.meetings += 1;

      return [201, { data: { id: `meeting-${state.meetings}` } }];
    }

    if (method === 'PATCH') {
      closed.push(path.replace('/meetings/', ''));

      return [200, { data: {} }];
    }

    if (method === 'POST' && path === '/presets') {
      const made = z
        .object({ name: z.string(), config: z.object({ view_type: z.string() }) })
        .parse(body);

      presets.set(made.name, made.config);

      return [201, { data: {} }];
    }

    if (path === '/presets') return [200, { data: [{ id: 'video', name: VIDEO }] }];

    if (path === '/presets/video')
      return [200, { data: { permissions: {}, ui: {}, config: presets.get(VIDEO) } }];

    const joining = Participant.parse(body);

    return presets.has(joining.preset_name)
      ? [
          201,
          { data: { token: `${path}:${joining.preset_name}:${joining.custom_participant_id}` } },
        ]
      : [404, { error: { message: `No preset found with name ${joining.preset_name}` } }];
  };

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';

      req.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      req.on('end', () => {
        const path = (req.url ?? '').replace('/accounts/acc/realtime/kit/app', '');
        const [status, data] = answer(req.method ?? '', path, body ? JSON.parse(body) : null);

        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(data));
      });
    }).listen(0);
    await once(server, 'listening');

    const address = server.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    Object.assign(config.chat.calls, {
      apiUrl: `http://127.0.0.1:${address.port}`,
      accountId: 'acc',
      appId: 'app',
      token: 'test-token',
    });
  });

  afterAll(() => {
    Object.assign(config.chat.calls, { accountId: undefined, appId: undefined, token: undefined });
    server.close();
  });

  return { presets, closed, state };
};

/** Two minutes go by for a call; `silent` people sent no sign of life meanwhile. */
const passTime = async (callId: string, silent: string[]) => {
  await adminDb()
    .update(chatCalls)
    .set({ createdAt: TWO_MINUTES_AGO })
    .where(eq(chatCalls.id, callId));
  await adminDb()
    .update(chatCallPeople)
    .set({ seenAt: TWO_MINUTES_AGO })
    .where(and(eq(chatCallPeople.callId, callId), inArray(chatCallPeople.userId, silent)));

  await makeDue();
  await settle();
};

describe('voice and video calls in chat', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const kit = useRealtimeKit();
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

  const direct = async () => (await t.owner().chat.openDirect({ userIds: [t.ids.member] })).id;

  const newGroup = async () =>
    (await t.owner().chat.createGroup({ name: 'Team', userIds: [t.ids.member, third] })).id;

  const lastLine = async (channelId: string) =>
    (await t.owner().chatMessages.list({ channelId })).data[0];

  const missedNotices = async (client: ReturnType<typeof t.member>, channelId: string) =>
    (await client.notifications.list({})).data.filter(
      (item) => item.kind === 'core.chat.missed_call' && item.link === `/chat/${channelId}`,
    );

  it('rings the other person, connects both, and leaves how long they talked', async () => {
    const channelId = await direct();
    const started = await t.owner().chatCalls.start({ channelId, kind: 'voice' });

    expect(started.call).toMatchObject({
      channelId,
      kind: 'voice',
      startedBy: t.ids.owner,
      answeredAt: null,
    });
    expect(started.token).toContain(`erxes_voice:${t.ids.owner}`);
    expect(kit.presets.get('erxes_voice')).toMatchObject({ view_type: 'AUDIO_ROOM' });

    const ringing = await t.member().chatCalls.live();

    expect(ringing.enabled).toBe(true);
    expect(ringing.data[0]?.people.find((person) => person.id === t.ids.member)?.state).toBe(
      'ringing',
    );
    expect((await thirdMember().chatCalls.live()).data).toEqual([]);
    expect((await t.other().chatCalls.live()).data).toEqual([]);

    const answered = await t.member().chatCalls.join({ id: started.call.id });

    expect(answered.token).toContain(t.ids.member);
    expect(answered.call.answeredAt).not.toBeNull();

    await t.member().chatCalls.seen({ id: started.call.id });
    await t.member().chatCalls.leave({ id: started.call.id });
    await settle();

    expect((await t.owner().chatCalls.live()).data).toEqual([]);
    expect(await lastLine(channelId)).toMatchObject({
      kind: 'system',
      userId: t.ids.owner,
      body: 'call voice 1',
    });
    expect(kit.closed).toContain('meeting-1');
    await expect(t.owner().chatCalls.seen({ id: started.call.id })).rejects.toMatchObject({
      status: 409,
      code: 'CALL_ENDED',
    });
    await expect(t.owner().chatCalls.join({ id: started.call.id })).rejects.toMatchObject({
      code: 'CALL_ENDED',
    });
  });

  it('ends on a decline without calling it missed', async () => {
    const channelId = await direct();
    const { call } = await t.owner().chatCalls.start({ channelId, kind: 'video' });

    await t.member().chatCalls.decline({ id: call.id });

    expect((await t.owner().chatCalls.live()).data).toEqual([]);
    expect(await lastLine(channelId)).toMatchObject({ body: 'call video missed' });
    expect(await missedNotices(t.member(), channelId)).toEqual([]);
  });

  it('tells who missed a call, when it rang out or its starter gave up', async () => {
    const channelId = await direct();
    const rangOut = await t.owner().chatCalls.start({ channelId, kind: 'voice' });

    await passTime(rangOut.call.id, []);

    expect((await t.owner().chatCalls.live()).data).toEqual([]);
    expect(await missedNotices(t.member(), channelId)).toHaveLength(1);

    const gaveUp = await t.owner().chatCalls.start({ channelId, kind: 'voice' });

    await t.owner().chatCalls.leave({ id: gaveUp.call.id });

    expect(await missedNotices(t.member(), channelId)).toHaveLength(2);
    expect(await missedNotices(t.owner(), channelId)).toEqual([]);
  });

  it('keeps one call per conversation, and a group’s goes on while two are in it', async () => {
    const channelId = await newGroup();
    const first = await t.owner().chatCalls.start({ channelId, kind: 'video' });
    const second = await t.member().chatCalls.start({ channelId, kind: 'voice' });

    expect(second.call).toMatchObject({ id: first.call.id, kind: 'video' });
    expect(second.token).toContain(VIDEO);

    await thirdMember().chatCalls.join({ id: first.call.id });
    await t.owner().chatCalls.leave({ id: first.call.id });

    expect((await t.owner().chatCalls.live()).data).toMatchObject([{ id: first.call.id }]);

    await t.owner().chatCalls.join({ id: first.call.id });
    await passTime(first.call.id, [t.ids.owner]);

    const [live] = (await t.member().chatCalls.live()).data;

    expect(live?.people.find((person) => person.id === t.ids.owner)?.state).toBe('left');

    await passTime(first.call.id, [t.ids.member]);

    expect((await thirdMember().chatCalls.live()).data).toEqual([]);
  });

  it('refuses calls in channels, by outsiders, and while Cloudflare is down', async () => {
    const channelId = await direct();

    const channel = await t.owner().chat.create({ name: 'calls-room', visibility: 'public' });

    await expect(
      t.owner().chatCalls.start({ channelId: channel.id, kind: 'voice' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(thirdMember().chatCalls.start({ channelId, kind: 'voice' })).rejects.toMatchObject(
      { status: 404 },
    );

    const { call } = await t.owner().chatCalls.start({ channelId, kind: 'voice' });

    await expect(thirdMember().chatCalls.join({ id: call.id })).rejects.toMatchObject({
      status: 404,
    });
    await expect(t.other().chatCalls.join({ id: call.id })).rejects.toMatchObject({ status: 404 });
    await t.owner().chatCalls.leave({ id: call.id });

    kit.state.down = true;

    await expect(t.owner().chatCalls.start({ channelId, kind: 'voice' })).rejects.toMatchObject({
      status: 502,
      code: 'CALL_FAILED',
    });

    kit.state.down = false;

    expect((await t.member().chatCalls.live()).data).toEqual([]);
  });

  it('says so where the server has no calls set up', async () => {
    const channelId = await direct();

    config.chat.calls.token = undefined;

    expect(await t.owner().chatCalls.live()).toEqual({ enabled: false, data: [] });
    await expect(t.owner().chatCalls.start({ channelId, kind: 'voice' })).rejects.toMatchObject({
      status: 409,
      code: 'CALLS_OFF',
    });

    config.chat.calls.token = 'test-token';
  });
});
