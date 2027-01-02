import { agentFiles, aiUsage, assistantThreads, newId, users } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import {
  chat,
  follow,
  messagesOf,
  resultsOf,
  textOf,
  userMessage,
  userPartsOf,
} from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import {
  connectProvider,
  fakeModel,
  inSteps,
  isSummaryRequest,
  LONG_REPORTS,
  systemOf,
  userTextOf,
} from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0204';

const SCHEDULE = {
  action: 'create',
  name: 'Morning report',
  goal: 'Report the new customers',
  trigger: { kind: 'schedule', every: 'day', at: '09:00' },
};

const go = (api: CoreClient, threadId: string, text: string) =>
  chat(api, { threadId, message: userMessage(text) });

describe('a chat the team shares with an AI employee', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let reporter: Awaited<ReturnType<typeof teamAgent>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await connectProvider(t.other(), KEY);
    reporter = await teamAgent(t.owner(), 'Daily reporter');
    await adminDb()
      .update(users)
      .set({ fullName: 'Olivia Owner', avatarUrl: 'https://img.test/olivia.png' })
      .where(eq(users.id, t.ids.owner));
    await adminDb().update(users).set({ fullName: 'Sara [Bat]' }).where(eq(users.id, t.ids.member));
  });

  afterAll(() => model.close());

  const start = (api: CoreClient, text: string) =>
    chat(api, { actsAs: reporter.userId, message: userMessage(text) });

  it('names each sender, counts who wrote, and shows it to the whole team', async () => {
    model.script(() => ({ text: 'Noted.' }));

    const { threadId } = await start(t.owner(), 'What sold yesterday?');

    await go(t.member(), threadId, 'And last week?');
    await go(t.member(), threadId, 'Per branch, please');

    const view = await follow(t.owner(), threadId);
    const olivia = { id: t.ids.owner, name: 'Olivia Owner', email: 'owner@acme.mn' };
    const sara = { id: t.ids.member, name: 'Sara [Bat]', email: 'member@acme.mn' };

    expect(userPartsOf(view)).toEqual([
      [
        { type: 'data-sender', data: { ...olivia, avatarUrl: 'https://img.test/olivia.png' } },
        { type: 'text', text: 'What sold yesterday?' },
      ],
      [
        { type: 'data-sender', data: { ...sara, avatarUrl: null } },
        { type: 'text', text: 'And last week?' },
      ],
      [
        { type: 'data-sender', data: { ...sara, avatarUrl: null } },
        { type: 'text', text: 'Per branch, please' },
      ],
    ]);

    const request = model.chats().at(-1);

    expect(userTextOf(request)).toBe('[From: Sara Bat]\nPer branch, please');
    expect(JSON.stringify(request?.messages)).toContain('[From: Olivia Owner]');
    expect(request && systemOf(request)).toContain('The team shares this chat');

    const participants = [
      { ...sara, messageCount: 2 },
      { ...olivia, messageCount: 1 },
    ];

    for (const api of [t.owner(), t.member()]) {
      expect(await api.assistant.thread({ id: threadId })).toMatchObject({
        userId: t.ids.owner,
        participants,
      });
      expect((await api.assistant.threads({ actsAs: reporter.userId })).data).toMatchObject([
        { id: threadId, participants },
      ]);
    }

    expect((await t.member().assistant.entries({ id: threadId })).entries.length).toBeGreaterThan(
      5,
    );
    expect(await t.member().assistant.updateThread({ id: threadId, title: 'Sales' })).toMatchObject(
      {
        title: 'Sales',
        participants,
      },
    );
    await expect(t.other().assistant.thread({ id: threadId })).rejects.toMatchObject({
      status: 404,
    });
    await expect(go(t.other(), threadId, 'Hi')).rejects.toMatchObject({ status: 404 });
  });

  it('keeps the assistant’s own chats to their member', async () => {
    model.script(() => ({ text: 'Hello.' }));

    const { threadId, view } = await chat(t.owner(), { message: userMessage('Hi') });

    expect(userPartsOf(view)).toEqual([[{ type: 'text', text: 'Hi' }]]);
    expect(await t.owner().assistant.thread({ id: threadId })).toMatchObject({ participants: [] });

    const strange = t.member();

    await expect(strange.assistant.thread({ id: threadId })).rejects.toMatchObject({ status: 404 });
    await expect(strange.assistant.entries({ id: threadId })).rejects.toMatchObject({
      status: 404,
    });
    await expect(go(strange, threadId, 'Hi')).rejects.toMatchObject({ status: 404 });
    await expect(strange.assistant.removeThread({ id: threadId })).rejects.toMatchObject({
      status: 404,
    });
    expect((await strange.assistant.threads({ scope: 'personal' })).data).toEqual([]);
    expect((await strange.assistant.threads({})).data.map(({ id }) => id)).not.toContain(threadId);
  });

  it('refuses a message that says who sent it', async () => {
    const data = { id: t.ids.owner, name: 'Olivia Owner', email: null, avatarUrl: null };

    await expect(
      t.member().assistant.send({
        actsAs: reporter.userId,
        message: { parts: [{ type: 'data-sender', data }, ...userMessage('Hi').parts] },
      }),
    ).rejects.toMatchObject({ code: 'ASSISTANT_INVALID_MESSAGE' });
  });

  it('acts with what the sender of each message may do, also for one sent while it answers', async () => {
    const tokens = { prompt: 10, completion: 5 };

    model.script(
      inSteps(
        { tool: 'manageMyWorkflows', input: SCHEDULE, delayMs: 600, tokens },
        { text: 'Done.', tokens },
      ),
    );

    const { threadId } = await t
      .owner()
      .assistant.send({ actsAs: reporter.userId, message: userMessage('Schedule it') });

    await t.member().assistant.send({ threadId, message: userMessage('Schedule mine too') });

    const view = await follow(
      t.member(),
      threadId,
      (seen) =>
        resultsOf(seen, 'manageMyWorkflows').length === 2 &&
        messagesOf(seen).at(-1)?.role === 'assistant' &&
        textOf(seen) === 'Done.',
      15_000,
    );

    expect(resultsOf(view, 'manageMyWorkflows')).toEqual([
      expect.objectContaining({ ok: true }),
      expect.objectContaining({
        ok: false,
        code: 'FORBIDDEN',
        permission: 'automations.manage',
      }),
    ]);

    const repliesTo = (userId: string) =>
      adminDb().$count(
        aiUsage,
        and(
          eq(aiUsage.conversation, threadId),
          eq(aiUsage.agentId, reporter.id),
          eq(aiUsage.userId, userId),
        ),
      );

    // Two replies each, and the title of the chat the owner started.
    await expect.poll(() => repliesTo(t.ids.owner)).toBe(3);
    expect(await repliesTo(t.ids.member)).toBe(2);
  });

  it('counts a summary for the member whose message started it, not one who writes meanwhile', async () => {
    model.script((request) =>
      isSummaryRequest(request)
        ? { text: 'Stock so far.', delayMs: 1500, tokens: { prompt: 777, completion: 7 } }
        : {
            text: 'Noted.',
            tokens: {
              prompt: userTextOf(request)?.includes('West: ') ? 130_000 : 1000,
              completion: 5,
            },
          },
    );

    const { threadId } = await start(t.owner(), 'Here is our stock');

    for (const report of [...LONG_REPORTS, 'Go on']) await go(t.owner(), threadId, report);

    await go(t.member(), threadId, 'Thanks');

    const summaries = () =>
      adminDb()
        .select({ userId: aiUsage.userId })
        .from(aiUsage)
        .where(and(eq(aiUsage.conversation, threadId), eq(aiUsage.inputTokens, 777)));

    await expect.poll(summaries, { timeout: 10_000 }).toEqual([{ userId: t.ids.owner }]);
  });

  it('goes on after the last sender left, for the one who writes next', async () => {
    model.script(() => ({ text: 'Still here.' }));

    const left = newId();

    await adminDb().insert(users).values({
      id: left,
      orgId: t.ids.org,
      email: 'left@acme.mn',
      role: 'member',
      status: 'active',
    });

    const leaver = t.client({ user: left, org: t.ids.org });
    const { threadId } = await start(leaver, 'One last thing');

    await t.owner().users.disable({ id: left });

    const { view } = await go(t.member(), threadId, 'Anyone here?');

    expect(textOf(view)).toBe('Still here.');
  });

  it('is deleted by the member who started it or one who manages the assistant', async () => {
    model.script(() => ({ text: 'Ok.' }));

    const owners = await start(t.owner(), 'Keep this');
    const members = await start(t.member(), 'Mine');

    await expect(t.member().assistant.removeThread({ id: owners.threadId })).rejects.toMatchObject({
      code: 'NOT_ALLOWED',
    });
    expect(textOf(await follow(t.member(), owners.threadId))).toBe('Ok.');

    await t.member().assistant.removeThread({ id: members.threadId });
    await t.owner().assistant.removeThread({ id: owners.threadId });

    const again = await start(t.member(), 'Mine again');

    await t.owner().assistant.removeThread({ id: again.threadId });

    const left = (await t.owner().assistant.threads({ limit: 100 })).data.map(({ id }) => id);

    for (const { threadId } of [owners, members, again]) expect(left).not.toContain(threadId);
  });

  it('shows the team its files and sub-agents', async () => {
    const writer = await teamAgent(t.owner(), 'Writer');

    model.script((request) =>
      systemOf(request).includes('You are running as a delegated subagent')
        ? { text: 'Counted.' }
        : inSteps(
            { tool: 'writeWorkspace', input: { path: 'plan.md', content: '# Plan' } },
            { tool: 'runSubagent', input: { title: 'Count', task: 'Count them' } },
            { text: 'Written.' },
          )(request),
    );

    const { threadId } = await chat(
      t.owner(),
      { actsAs: writer.userId, message: userMessage('Plan it') },
      undefined,
      20_000,
    );

    const { data } = await t.member().assistant.files({ actsAs: writer.userId });

    expect(data).toMatchObject([{ path: 'plan.md', threadId }]);
    expect(await t.member().assistant.fileContent({ id: data[0]?.id ?? '' })).toMatchObject({
      text: '# Plan',
    });
    expect((await t.member().assistant.subagents({ threadId })).data).toMatchObject([
      { title: 'Count', status: 'done', actsAs: writer.userId },
    ]);

    // An @mention reply or a record's work is the member's who asked, and so is its file.
    await adminDb()
      .update(assistantThreads)
      .set({ background: true })
      .where(eq(assistantThreads.id, threadId));

    expect((await t.member().assistant.files({ actsAs: writer.userId })).data).toEqual([]);
    expect((await t.member().assistant.subagents({ threadId })).data).toEqual([]);
    await expect(t.member().assistant.thread({ id: threadId })).rejects.toMatchObject({
      status: 404,
    });
    expect(
      await adminDb().select().from(agentFiles).where(eq(agentFiles.threadId, threadId)),
    ).toHaveLength(1);
  });

  it('names the member a workflow belongs to when nobody wrote yet', async () => {
    const nightly = await teamAgent(t.owner(), 'Nightly');

    const { id } = await t.owner().automations.create({
      name: 'Nightly check',
      definition: {
        trigger: { kind: 'manual' },
        steps: [{ id: 'ai', type: 'ai', agentId: nightly.userId, goal: 'Check the orders' }],
      },
    });

    model.script(() => ({ text: 'All good.' }));
    await t.owner().automations.activate({ id });
    await t.owner().automations.start({ id });
    await settle();

    const { data } = await t.member().assistant.threads({ actsAs: nightly.userId });

    expect(data).toMatchObject([
      { title: 'Nightly check', participants: [{ id: t.ids.owner, messageCount: 0 }] },
    ]);

    await go(t.member(), data[0]?.id ?? '', 'Which orders?');

    expect(
      (await t.owner().assistant.thread({ id: data[0]?.id ?? '' })).participants,
    ).toMatchObject([{ id: t.ids.member, messageCount: 1 }]);
  });
});
