import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, userTextOf } from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-chat-tests-08';

const WORDS = 'First I look at every open deal, then I sort them by value, then I write it down. ';

describe('the thread behind a direct chat with an AI employee', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  const directWith = async (name: string) => {
    const { userId } = await teamAgent(t.owner(), name);
    const { id } = await t.owner().chat.openDirect({ userIds: [userId] });
    const say = (body: string) => t.owner().chatMessages.send({ channelId: id, body });
    const threadId = async () => (await t.owner().chat.channel({ id })).assistantThreadId ?? '';
    const lines = async () => (await t.owner().chatMessages.list({ channelId: id })).data;

    const answers = async () =>
      (await lines()).filter((line) => line.userId === userId).map(({ body }) => body);

    return { say, threadId, answers };
  };

  /** `meanwhile` runs once the model got the message, before the work settles. */
  const whileReplying = async (meanwhile: () => Promise<unknown>) => {
    const before = model.chats().length;
    const settled = settle();

    while (model.chats().length === before) await sleep(20);

    await meanwhile();
    await settled;
  };

  it('lasts, so the employee remembers, and reads each message once', async () => {
    const { say, threadId } = await directWith('Rememberer');

    model.script(() => ({ text: 'Noted.' }));

    await say('Our fiscal year starts in April');
    await settle();

    const first = await threadId();

    await say('When does it start?');
    await settle();

    expect(await threadId()).toBe(first);

    const last = model.chats().at(-1);

    expect(JSON.stringify(last?.messages)).toContain('Our fiscal year starts in April');
    expect(userTextOf(last)).toContain('When does it start?');
    expect(userTextOf(last)).not.toContain('Our fiscal year starts in April');
  });

  it('knows its first message may answer the question it opened with', async () => {
    const { say } = await directWith('Opener');

    model.script(() => ({ text: 'Which part of sales?' }));

    await say('Sales');
    await settle();
    expect(userTextOf(model.chats().at(-1))).toContain('asking what to do first');

    await say('Open deals');
    await settle();
    expect(userTextOf(model.chats().at(-1))).not.toContain('asking what to do first');
  });

  it('shows its steps to the member it answers, and to nobody else', async () => {
    const { say, threadId } = await directWith('Private one');

    model.script(() => ({ text: 'Done.' }));

    const asked = await say('Check the leads');

    await settle();

    const id = await threadId();
    const { entries } = await t.owner().assistant.entries({ id, limit: 50 });

    expect(JSON.stringify(entries)).toContain(
      JSON.stringify({ type: 'data-chat', data: { messageId: asked.id } }),
    );
    await expect(t.member().assistant.entries({ id, limit: 50 })).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });

    const listed = (await t.owner().assistant.threads({})).data.map((thread) => thread.id);

    expect(listed).not.toContain(id);
    await expect(
      t.owner().assistant.send({
        threadId: id,
        message: { parts: [{ type: 'text', text: 'Here instead' }] },
      }),
    ).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });
  });

  it('reads a message sent while it works, and answers both once', async () => {
    const { say, answers } = await directWith('Steered');

    model.script((request) =>
      userTextOf(request).includes('Only the big ones')
        ? { text: 'Only the big ones, then.' }
        : { tool: 'searchApi', input: { query: 'deals' }, delayMs: 3000 },
    );

    await say('List the open deals');
    await whileReplying(() => say('Only the big ones'));

    expect(await answers()).toEqual(['Only the big ones, then.']);
  });

  it('says nothing when the member stops it', async () => {
    const { say, threadId, answers } = await directWith('Stopped');

    model.script(() => ({ text: WORDS.repeat(20), delayMs: 30 }));

    await say('Write a long list');
    await whileReplying(async () => t.owner().assistant.stopThread({ id: await threadId() }));

    expect(await answers()).toEqual([]);
  });

  it('never begins what the member stopped before, and answers what comes after', async () => {
    const { say, threadId, answers } = await directWith('Stopped early');

    model.script(() => ({ text: 'Noted.' }));

    await say('Hello');
    await settle();

    const asked = model.chats().length;

    await say('Read the long file');
    await t.owner().assistant.stopThread({ id: await threadId() });
    await settle();

    expect(model.chats()).toHaveLength(asked);

    await say('Read the short one');
    await settle();

    expect(await answers()).toEqual(['Noted.', 'Noted.']);
  });
});
