import { StreamTyping } from '@erxes/core-contract';
import type { EventSourceMessage } from 'eventsource-parser/stream';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { liveHub } from '~/modules/live/hub';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel } from './fakeModel';
import { of, openStream, startLive } from './liveStream';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-typing-tests-1';

const typed = (events: EventSourceMessage[]) =>
  of(events, 'typing').map((message) => StreamTyping.parse(JSON.parse(message.data)));

describe('who is typing in chat', { timeout: 60_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let agent: Awaited<ReturnType<typeof teamAgent>>;

  const listen = async (user: string, org = t.ids.org) => {
    const stream = await openStream(t.url('/core/v1/stream'), t.headers(await t.token(user, org)));

    await stream.next('hello');

    return stream;
  };

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    agent = await teamAgent(t.owner(), 'Ops desk');
    await startLive();
  });

  afterAll(async () => {
    await liveHub.stop();
    await model.close();
  });

  it('tells the conversation’s other people, and where: the conversation or a thread', async () => {
    const room = await t
      .owner()
      .chat.create({ name: 'deals', visibility: 'private', memberIds: [t.ids.member] });

    const root = await t.owner().chatMessages.send({ channelId: room.id, body: 'Any news?' });

    const outsider = await t.owner().users.invite({
      email: 'outsider@acme.mn',
      password: 'Outside-the-room-1',
      fullName: 'Oyun',
      role: 'member',
    });

    const [owner, member, teammate, other] = await Promise.all([
      listen(t.ids.owner),
      listen(t.ids.member),
      listen(outsider.id),
      listen(t.ids.otherOwner, t.ids.otherOrg),
    ]);

    await t.member().chat.typing({ id: room.id });
    await t.member().chat.typing({ id: room.id, threadId: root.id });
    await owner.next('typing', (message) => message.data.includes(root.id));

    expect(typed(owner.events)).toMatchObject([
      { channelId: room.id, threadId: null, userId: t.ids.member },
      { channelId: room.id, threadId: root.id, userId: t.ids.member },
    ]);
    expect([member, teammate, other].flatMap(({ events }) => typed(events))).toEqual([]);

    // What they send next is later than the signal, which is how a browser ends it.
    const sent = await t.member().chatMessages.send({ channelId: room.id, body: 'Signed!' });

    expect(Date.parse(sent.createdAt)).toBeGreaterThan(
      Date.parse(typed(owner.events)[0]?.at ?? ''),
    );

    await Promise.all([owner, member, teammate, other].map((stream) => stream.close()));
  });

  it('shows an AI employee from the moment it is asked until its answer', async () => {
    model.script(() => ({ text: 'Two deals closed.', delayMs: 1500 }));

    const direct = await t.owner().chat.openDirect({ userIds: [agent.userId] });
    const owner = await listen(t.ids.owner);

    await t.owner().chatMessages.send({ channelId: direct.id, body: 'How was today?' });
    // No worker runs yet: being asked is enough.
    await owner.next('typing');
    expect(typed(owner.events)).toMatchObject([
      { channelId: direct.id, threadId: null, userId: agent.userId },
    ]);

    await settle();

    const [answer] = (await t.owner().chatMessages.list({ channelId: direct.id })).data;
    const signals = typed(owner.events);

    expect(answer).toMatchObject({ userId: agent.userId, body: 'Two deals closed.' });
    // Asked, picked up, and again 3 seconds into the 4.5 its three words take.
    expect(signals.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...signals.map(({ at }) => Date.parse(at)))).toBeLessThan(
      Date.parse(answer?.createdAt ?? ''),
    );

    await owner.close();
  });
});
