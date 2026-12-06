import { aiUsage, users } from '@erxes/core-db';
import { asc, eq, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { closeAgents } from '~/modules/agents/host';
import { chat, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, TITLE_TOKENS } from './fakeModel';
import { pluginRest } from './pluginRest';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0093';

const READS_PRODUCTS = { areas: { products: 'read' } } as const;

const counted = (where: SQL) =>
  adminDb()
    .select({
      source: aiUsage.source,
      agentId: aiUsage.agentId,
      plugin: aiUsage.plugin,
      agentKey: aiUsage.agentKey,
      userId: aiUsage.userId,
      provider: aiUsage.provider,
      inputTokens: aiUsage.inputTokens,
      cacheReadTokens: aiUsage.cacheReadTokens,
      cacheWriteTokens: aiUsage.cacheWriteTokens,
      outputTokens: aiUsage.outputTokens,
    })
    .from(aiUsage)
    .where(where)
    .orderBy(asc(aiUsage.createdAt), asc(aiUsage.id));

describe('the tokens core counts for every AI run', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let hr: Awaited<ReturnType<typeof pluginRest>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    hr = await pluginRest(t.url(''));
    Object.assign(config.assistant.endpoints, { kimi: model.url });

    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '3.0.0',
      scopes: ['agents:run'],
      api: { url: hr.url },
      agents: [{ key: 'helper', name: 'Leave helper', summary: 'Answers questions about leave' }],
    });
    await connectProvider(t.owner(), KEY);
    await adminDb().update(users).set({ role: 'admin' }).where(eq(users.id, t.ids.member));
    hr.agentSetup.answer = { instructions: 'You answer about leave.', audience: 'team' };
  });

  afterAll(async () => {
    await closeAgents();
    await Promise.all([model.close(), hr.close()]);
  });

  it("counts each reply of a member's assistant chat, cached input apart, and the chat's title", async () => {
    model.script(
      inSteps(
        {
          tool: 'searchApi',
          input: { query: 'customers' },
          tokens: { prompt: 700, completion: 40, cached: 500 },
        },
        { text: 'You can list customers.', tokens: { prompt: 900, completion: 60 } },
      ),
    );

    const { threadId } = await chat(t.member(), { message: userMessage('What can you do?') });
    const mine = { source: 'assistant', agentId: null, plugin: null, userId: t.ids.member };

    await expect.poll(() => counted(eq(aiUsage.conversation, threadId))).toHaveLength(3);
    expect(await counted(eq(aiUsage.conversation, threadId))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ...mine,
          provider: 'kimi',
          inputTokens: 200,
          cacheReadTokens: 500,
          cacheWriteTokens: 0,
          outputTokens: 40,
        }),
        expect.objectContaining({
          ...mine,
          inputTokens: 900,
          cacheReadTokens: 0,
          outputTokens: 60,
        }),
        expect.objectContaining({
          ...mine,
          inputTokens: TITLE_TOKENS.prompt,
          outputTokens: TITLE_TOKENS.completion,
        }),
      ]),
    );
  });

  it("counts a plugin agent's run under the plugin, its agent and the member whose chat it is", async () => {
    model.script(() => ({ text: 'You have 12 days.', tokens: { prompt: 300, completion: 25 } }));

    await chat(t.member(), {
      plugin: 'hr',
      agentKey: 'helper',
      instance: 'leave',
      message: userMessage('How many leave days do I have?'),
    });

    const theirs = {
      source: 'plugin_agent',
      agentId: null,
      plugin: 'hr',
      agentKey: 'helper',
      userId: t.ids.member,
    };

    await expect.poll(() => counted(eq(aiUsage.plugin, 'hr'))).toHaveLength(2);
    expect(await counted(eq(aiUsage.plugin, 'hr'))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ...theirs, inputTokens: 300, outputTokens: 25 }),
        expect.objectContaining({ ...theirs, inputTokens: TITLE_TOKENS.prompt }),
      ]),
    );
  });

  it('counts an agent that is not on the team, and a run that ends without an answer', async () => {
    const { id } = await t.owner().agents.create({
      name: 'Front desk',
      instructions: 'Greet people.',
      access: READS_PRODUCTS,
    });

    model.script(() => ({ text: 'Hello.', tokens: { prompt: 400, completion: 200 } }));
    await t.owner().agents.try({ id, text: 'Hi', restart: true });

    expect(await t.owner().agents.get({ id })).toMatchObject({ inTeam: false, usedThisMonth: 600 });

    model.script(
      inSteps(
        {
          tool: 'searchApi',
          input: { query: 'products' },
          tokens: { prompt: 300, completion: 20 },
        },
        { status: 402, error: 'Out of credit' },
      ),
    );

    await expect(t.owner().agents.try({ id, text: 'List products' })).rejects.toMatchObject({
      code: 'AGENT_RUN_FAILED',
    });
    expect(await t.owner().agents.get({ id })).toMatchObject({ usedThisMonth: 920 });
    expect(await counted(eq(aiUsage.agentId, id))).toEqual([
      expect.objectContaining({ source: 'agent', userId: t.ids.owner, outputTokens: 200 }),
      expect.objectContaining({ source: 'agent', userId: t.ids.owner, outputTokens: 20 }),
    ]);
  });

  it("counts a member's replies in an AI employee's chat, and refuses them past its limit", async () => {
    const employee = await teamAgent(t.owner(), 'Reporter');

    await t.owner().agents.update({ id: employee.id, monthlyTokenLimit: 1500 });
    model.script(() => ({
      text: '12 customers joined.',
      tokens: { prompt: 500, completion: 100 },
    }));

    const workflow = await t.owner().automations.create({
      name: 'Weekly customers',
      definition: {
        trigger: { kind: 'manual' },
        steps: [{ id: 'ai', type: 'ai', agentId: employee.userId, goal: 'Report new customers' }],
      },
    });

    await t.owner().automations.activate({ id: workflow.id });
    await t.owner().automations.start({ id: workflow.id });
    await settle();

    const { data } = await t.owner().assistant.threads({ search: 'Weekly customers' });
    const threadId = data[0]?.id ?? '';

    expect(await t.owner().agents.get({ id: employee.id })).toMatchObject({ usedThisMonth: 600 });

    await chat(t.owner(), { threadId, message: userMessage('And last week?') });

    expect(await t.owner().agents.get({ id: employee.id })).toMatchObject({ usedThisMonth: 1200 });

    await chat(t.owner(), { threadId, message: userMessage('And the week before?') });

    expect(await t.owner().agents.get({ id: employee.id })).toMatchObject({ usedThisMonth: 1800 });
    await expect(
      t.owner().assistant.send({ threadId, message: userMessage('One more') }),
    ).rejects.toMatchObject({ status: 400, code: 'LIMIT_EXCEEDED' });
    await expect(
      t.hr().agents.submit({ id: employee.id, key: 'chat-1', text: 'Hello' }),
    ).rejects.toMatchObject({ status: 400, code: 'LIMIT_EXCEEDED' });
    await expect(
      t.other().assistant.send({ threadId, message: userMessage('Mine?') }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });

    const limits = await t.owner().notifications.list({ kind: 'core.assistant.limit' });

    expect(limits.data.filter((entry) => entry.title.startsWith('Reporter'))).toHaveLength(1);
  });

  it('tells the maker of an agent that joins the team already past its limit, though the run is refused', async () => {
    const { id } = await t.owner().agents.create({
      name: 'Late joiner',
      instructions: 'Greet people.',
      access: READS_PRODUCTS,
    });

    model.script(() => ({ text: 'Hello.', tokens: { prompt: 400, completion: 200 } }));
    await t.owner().agents.try({ id, text: 'Hi', restart: true });
    await t.owner().agents.update({ id, inTeam: true, monthlyTokenLimit: 500 });

    await expect(t.owner().agents.try({ id, text: 'Again' })).rejects.toMatchObject({
      status: 400,
      code: 'LIMIT_EXCEEDED',
    });
    await expect(t.owner().agents.try({ id, text: 'Once more' })).rejects.toMatchObject({
      code: 'LIMIT_EXCEEDED',
    });

    const limits = await t.owner().notifications.list({ kind: 'core.assistant.limit' });

    expect(limits.data.filter((entry) => entry.title.startsWith('Late joiner'))).toHaveLength(1);
  });
});
