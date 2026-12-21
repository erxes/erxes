import { assistantReferences, assistantThreads, chatMembers } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { addEmployeesWhereTheyPosted } from '~/modules/chat/employeeMembers';
import { chat, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import {
  type ChatRequest,
  connectProvider,
  fakeModel,
  inSteps,
  systemOf,
  textOf,
} from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-employee-runs-0207';

const toolsOf = (request: ChatRequest | undefined) =>
  (request?.tools ?? []).map((tool) => tool.function.name);

const list = (channelId: string) => ({
  tool: 'callApi',
  input: { procedure: 'chatMessages.list', input: { channelId } },
});

const toolResultsOf = (request: ChatRequest | undefined) =>
  (request?.messages ?? [])
    .filter((message) => message.role === 'tool')
    .map((message) => textOf(message.content));

describe('what an AI employee may use on each kind of run', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let agent: Awaited<ReturnType<typeof teamAgent>>;
  let seen: ChatRequest[] = [];

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    agent = await teamAgent(t.owner(), 'Ops desk');
  });

  afterAll(() => model.close());

  const answer = (...steps: Parameters<typeof inSteps>) => {
    seen = [];

    const script = inSteps(...steps);

    model.script((request) => {
      seen.push(request);

      return script(request);
    });
  };

  it('opens the web to an employee only while its Web switch is on, in a chat the team shares', async () => {
    answer({ text: 'Hi.' });
    await chat(t.owner(), { actsAs: agent.userId, message: userMessage('hi') });

    const off = toolsOf(seen[0]);

    await t.owner().agents.update({ id: agent.id, web: true });
    answer({ text: 'Hi again.' });
    await chat(t.owner(), { actsAs: agent.userId, message: userMessage('hi again') });

    const on = toolsOf(seen[0]);

    await t.owner().agents.update({ id: agent.id, web: false });

    expect(off).not.toContain('webSearch');
    expect(on).toEqual(expect.arrayContaining(['webSearch', 'readWebPage']));
    expect(off).toEqual(expect.arrayContaining(['remember', 'saveSkill', 'runSubagent']));
    expect(systemOf(seen[0] ?? { model: '', messages: [] })).not.toContain(
      'Erxes personal assistant',
    );
  });

  it('gives a member’s own assistant its tools without sub-agents, which only employees start', async () => {
    await t.owner().assistant.updateSettings({ codeMode: true });
    answer({ text: 'Hi.' });
    await chat(t.owner(), { message: userMessage('hi') });

    const personal = toolsOf(seen[0]);

    answer({ text: 'Hi.' });
    await chat(t.owner(), { actsAs: agent.userId, message: userMessage('hi') });

    const employee = toolsOf(seen[0]);

    await t.owner().assistant.updateSettings({ codeMode: false });

    expect(personal).toEqual(
      expect.arrayContaining([
        'runCode',
        'createArtifact',
        'webSearch',
        'remember',
        'delegateTask',
      ]),
    );
    expect(personal).not.toContain('runSubagent');
    expect(employee).toContain('runSubagent');
  });

  it('answers in the team chat with a read-only mind, no record links and only its own conversation', async () => {
    await t.owner().customers.create({ firstName: 'Bat', primaryEmail: 'bat@acme.mn' });

    const other = await t.owner().chat.create({ name: 'plans', memberIds: [t.ids.member] });
    const direct = await t.owner().chat.openDirect({ userIds: [agent.userId] });

    answer({
      tools: [
        list(other.id),
        list(direct.id),
        { tool: 'callApi', input: { procedure: 'customers.list', input: { limit: 5 } } },
      ],
    });

    await t.owner().chatMessages.send({ channelId: direct.id, body: 'who are our customers?' });
    await settle();

    const [elsewhere, here, customers] = toolResultsOf(seen.at(-1));
    const offered = toolsOf(seen[0]);
    const system = systemOf(seen[0] ?? { model: '', messages: [] });

    expect(elsewhere).toContain('answer in this conversation only');
    expect(here).not.toContain('answer in this conversation only');
    expect(customers).toContain('Bat');
    expect(customers).not.toContain('[[ref:');
    expect(offered).toEqual(expect.arrayContaining(['callApi', 'loadSkill']));

    for (const tool of ['remember', 'saveSkill', 'runSubagent', 'webSearch', 'showOnPage'])
      expect(offered).not.toContain(tool);

    expect(system).toContain('You are Ops desk');
    expect(system).not.toContain('Erxes personal assistant');
    expect(system).not.toContain('<a2ui>');

    const [thread] = await adminDb()
      .select()
      .from(assistantThreads)
      .where(
        and(eq(assistantThreads.actsAs, agent.userId), eq(assistantThreads.purpose, 'channel')),
      );

    expect(thread).toMatchObject({ chatChannelId: direct.id, chatRootMessageId: null });

    const references = await adminDb()
      .select()
      .from(assistantReferences)
      .where(eq(assistantReferences.threadId, thread?.id ?? ''));

    expect(references).toEqual([]);

    const page = await t.owner().chatMessages.list({ channelId: direct.id });

    expect(page.data[0]).toMatchObject({ userId: agent.userId, body: 'Done.' });
  });

  it('adds an employee to the channels it already answered in, and to no other', async () => {
    answer({ text: 'On it.' });

    const answered = await t
      .owner()
      .chat.create({ name: 'releases', memberIds: [t.ids.member, agent.userId] });

    const quiet = await t.owner().chat.create({ name: 'random', memberIds: [t.ids.member] });

    await t.owner().chatMessages.send({
      channelId: answered.id,
      body: '@Ops desk when do we ship?',
      mentions: [agent.userId],
    });
    await settle();
    await t.owner().chat.removeMember({ id: answered.id, userId: agent.userId });

    const memberOf = async (channelId: string) =>
      (
        await adminDb()
          .select({ userId: chatMembers.userId })
          .from(chatMembers)
          .where(and(eq(chatMembers.channelId, channelId), eq(chatMembers.userId, agent.userId)))
      ).length > 0;

    expect(await memberOf(answered.id)).toBe(false);

    await adminDb().transaction((tx) => addEmployeesWhereTheyPosted(tx));
    await adminDb().transaction((tx) => addEmployeesWhereTheyPosted(tx));

    expect(await memberOf(answered.id)).toBe(true);
    expect(await memberOf(quiet.id)).toBe(false);
  });
});
