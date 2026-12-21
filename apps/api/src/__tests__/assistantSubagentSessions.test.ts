import { assistantSubagents, assistantThreads } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, follow, messagesOf, resultsOf, textOf, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { type ChatRequest, connectProvider, fakeModel, systemOf } from './fakeModel';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0101';

const Results = z.array(z.looseObject({ ok: z.boolean(), conversationId: z.number().int() }));

const isSubagent = (request: ChatRequest) =>
  systemOf(request).includes('You are running as a delegated subagent');

const hasToolResult = (request: ChatRequest) =>
  request.messages.some((message) => message.role === 'tool');

const delegating =
  (title: string, child: { text: string; delayMs?: number } | { tool: string }) =>
  (request: ChatRequest) => {
    if (isSubagent(request)) return 'tool' in child ? { ...child, input: {} } : child;

    return hasToolResult(request)
      ? { text: 'All done.' }
      : { tool: 'runSubagent', input: { title, task: `Do: ${title}`, maxTurns: 1 } };
  };

describe('sub-agent sessions', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let actsAs = '';

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    actsAs = (await teamAgent(t.owner(), 'Lead counter')).userId;
  });

  afterAll(() => model.close());

  const working = async () => (await t.owner().assistant.subagents({})).data;

  const delegated = async (title: string, text: string) => {
    model.script(delegating(title, { text }));

    const { threadId, view } = await chat(
      t.owner(),
      { actsAs, model: 'kimi-k3', message: userMessage('Delegate') },
      undefined,
      15_000,
    );

    return {
      threadId,
      conversationId: Results.parse(resultsOf(view, 'runSubagent'))[0]?.conversationId ?? 0,
    };
  };

  it('lists a working sub-agent, streams its conversation, and marks it done', async () => {
    model.script(delegating('Count the leads', { text: 'Twelve leads.', delayMs: 1500 }));

    const { threadId } = await t.owner().assistant.send({
      actsAs,
      model: 'kimi-k3',
      message: userMessage('Delegate the count'),
    });

    await expect
      .poll(working)
      .toEqual([
        expect.objectContaining({ threadId, title: 'Count the leads', status: 'working', actsAs }),
      ]);

    const [row] = await working();
    const conversationId = row?.conversationId ?? 0;
    const parent = await follow(t.owner(), threadId, undefined, 15_000);

    expect(Results.parse(resultsOf(parent, 'runSubagent'))[0]?.conversationId).toBe(conversationId);
    expect(await working()).toEqual([]);
    expect((await t.owner().assistant.subagents({ threadId })).data).toEqual([
      expect.objectContaining({ conversationId, status: 'done' }),
    ]);

    const events = await t
      .owner()
      .assistant.watch({ id: threadId, conversationId }, { signal: AbortSignal.timeout(5000) });

    for await (const event of events) {
      if (!('value' in event)) continue;

      expect(textOf(event.value)).toBe('Twelve leads.');
      expect(JSON.stringify(messagesOf(event.value))).not.toContain('All done.');

      break;
    }

    const { entries } = await t
      .owner()
      .assistant.entries({ id: threadId, conversationId, limit: 20 });

    expect(JSON.stringify(entries)).toContain('Twelve leads.');
  });

  it('opens only a sub-agent of the thread, and only inside the organisation', async () => {
    const { threadId, conversationId } = await delegated('Team work', 'Shared.');
    const asked = { id: threadId, conversationId, limit: 20 };

    await expect(t.member().assistant.entries(asked)).resolves.toBeDefined();
    await expect(t.other().assistant.entries(asked)).rejects.toMatchObject({ status: 404 });
    await expect(
      t.owner().assistant.entries({ ...asked, conversationId: conversationId + 1000 }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('still opens the sub-agents of an old personal chat, for its member only', async () => {
    const { threadId, conversationId } = await delegated('Private work', 'Secret.');
    const asked = { id: threadId, conversationId, limit: 20 };

    await adminDb()
      .update(assistantThreads)
      .set({ actsAs: null })
      .where(eq(assistantThreads.id, threadId));
    await adminDb()
      .update(assistantSubagents)
      .set({ actsAs: null })
      .where(eq(assistantSubagents.threadId, threadId));

    expect((await t.owner().assistant.subagents({ threadId })).data).toEqual([
      expect.objectContaining({ title: 'Private work', status: 'done', actsAs: null }),
    ]);
    expect(JSON.stringify((await t.owner().assistant.entries(asked)).entries)).toContain('Secret.');

    const chatItself = await t.owner().assistant.entries({ id: threadId, limit: 20 });

    expect(JSON.stringify(chatItself.entries)).toContain('All done.');

    const strangers = async () => {
      for await (const event of await t
        .member()
        .assistant.watch({ id: threadId, conversationId })) {
        return event;
      }

      return undefined;
    };

    await expect(strangers()).rejects.toMatchObject({ status: 404 });
    await expect(t.member().assistant.entries(asked)).rejects.toMatchObject({ status: 404 });
    expect((await t.member().assistant.subagents({ threadId })).data).toEqual([]);
  });

  it('marks a sub-agent failed when it runs out of turns or its thread is stopped', async () => {
    model.script(delegating('Loop', { tool: 'listWorkspace' }));

    const looped = await chat(
      t.owner(),
      { actsAs, model: 'kimi-k3', message: userMessage('Loop') },
      undefined,
      15_000,
    );

    expect((await t.owner().assistant.subagents({ threadId: looped.threadId })).data).toEqual([
      expect.objectContaining({ title: 'Loop', status: 'failed' }),
    ]);

    model.script(delegating('Slow', { text: 'Never.', delayMs: 10_000 }));

    const { threadId } = await t.owner().assistant.send({
      actsAs,
      model: 'kimi-k3',
      message: userMessage('Start slowly'),
    });

    await expect.poll(async () => (await working()).map(({ title }) => title)).toEqual(['Slow']);
    await t.owner().assistant.stopThread({ id: threadId });

    expect(await working()).toEqual([]);
    expect((await t.owner().assistant.subagents({ threadId, status: 'failed' })).data).toHaveLength(
      1,
    );
  });

  it('names the AI employee that delegated, never adds one to the team, and goes with its thread', async () => {
    const employee = await teamAgent(t.owner(), 'Daily reporter');
    const team = (await t.owner().agents.list({})).data.length;

    model.script(delegating('Gather orders', { text: 'Gathered.' }));

    const { threadId } = await chat(
      t.owner(),
      { actsAs: employee.userId, model: 'kimi-k3', message: userMessage('Report') },
      undefined,
      15_000,
    );

    // The team shares the chat, and the sub-agent's session with it.
    for (const api of [t.owner(), t.member()]) {
      const { data } = await api.assistant.subagents({ threadId });

      expect(data).toEqual([
        expect.objectContaining({ actsAs: employee.userId, title: 'Gather orders' }),
      ]);

      const conversationId = data[0]?.conversationId;
      const { entries } = await api.assistant.entries({ id: threadId, conversationId });

      expect(JSON.stringify(entries)).toContain('Gathered.');
    }

    expect((await t.owner().agents.list({})).data).toHaveLength(team);

    await t.owner().assistant.removeThread({ id: threadId });

    expect(
      await adminDb()
        .select()
        .from(assistantSubagents)
        .where(eq(assistantSubagents.threadId, threadId)),
    ).toEqual([]);
  });
});
