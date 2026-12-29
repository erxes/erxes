import { assistantWorks, automations } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { tickAutomations } from '~/modules/automations/triggers';
import { chat, follow, resultsOf, textOf, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { type ChatRequest, connectProvider, fakeModel, inSteps, type Script } from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0199';

const GOAL = 'Report the customers added since Monday';

const DAILY = { kind: 'schedule', every: 'day', at: '09:00' };

const Scheduled = z.looseObject({
  ok: z.literal(true),
  workflow: z.looseObject({
    id: z.string(),
    status: z.string(),
    nextRunAt: z.string().nullable(),
  }),
  employee: z.looseObject({ id: z.string(), userId: z.string(), created: z.boolean() }),
  link: z.string(),
});

const Delegated = z.looseObject({ threadId: z.string(), link: z.string(), answer: z.string() });

const offers = (request: ChatRequest, tool: string) =>
  request.tools?.some((item) => item.function.name === tool) ?? false;

/** The assistant and the AI employees share one model here: each gets its own script. */
const byAgent =
  (master: Script, employee: Script): Script =>
  (request) =>
    (offers(request, 'listAiTeam') ? master : employee)(request);

const start = (api: CoreClient, actsAs: string) =>
  api.assistant.send({ message: userMessage('Hi'), actsAs });

describe('the assistant as the master of an AI team', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let reporter: Awaited<ReturnType<typeof teamAgent>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await connectProvider(t.other(), KEY);
    reporter = await teamAgent(t.owner(), 'Reporter');
  });

  afterAll(() => model.close());

  /** One message whose reply calls `tool` with `input`, and what the tool answered. */
  const useTool = async (
    api: CoreClient,
    tool: string,
    input: Record<string, unknown>,
    actsAs?: string,
  ) => {
    model.script(inSteps({ tool, input }, { text: 'Done.' }));

    const { threadId, view } = await chat(api, { message: userMessage('Please do it'), actsAs });

    return { threadId, result: resultsOf(view, tool)[0] };
  };

  const statusOf = async (id: string) => (await t.owner().automations.get({ id })).status;

  describe('avatars', () => {
    it('gives each new AI employee its own look, never the assistant’s ink', async () => {
      const made = [await teamAgent(t.owner(), 'One'), await teamAgent(t.owner(), 'Two')];
      const { data } = await t.owner().agents.list();
      const looks = data.map((agent) => `${agent.avatarBody} ${agent.avatarColor}`);

      expect(data.map((agent) => agent.id)).toEqual(
        expect.arrayContaining([reporter.id, ...made.map((agent) => agent.id)]),
      );
      expect(new Set(looks).size).toBe(data.length);
      expect(data.map((agent) => agent.avatarColor)).not.toContain('ink');
    });

    it('changes body, colour and expression, and keeps them on other updates', async () => {
      const look = { avatarBody: 'cloud', avatarColor: 'pink', avatarExpression: 'proud' } as const;

      await t.owner().agents.update({ id: reporter.id, ...look });
      await t.owner().agents.update({ id: reporter.id, name: 'Reporter' });

      expect(await t.owner().agents.get({ id: reporter.id })).toMatchObject(look);
    });
  });

  describe('a chat with an AI employee', () => {
    it('is answered by the employee, and listed apart from the assistant’s own', async () => {
      model.script(() => ({ text: 'Reporter here.' }));

      const withReporter = await chat(t.owner(), {
        message: userMessage('Who are you?'),
        actsAs: reporter.userId,
      });

      const request = model.chats().at(-1);

      expect(textOf(withReporter.view)).toBe('Reporter here.');
      expect(JSON.stringify(request?.messages)).toContain('You are Reporter.');
      expect(request && offers(request, 'manageMyWorkflows')).toBe(true);
      expect(request && offers(request, 'scheduleTask')).toBe(false);

      const own = await chat(t.owner(), { message: userMessage('Hello') });

      const listed = async (query: Parameters<CoreClient['assistant']['threads']>[0]) =>
        (await t.owner().assistant.threads(query)).data.map((thread) => thread.id);

      expect(await listed({ actsAs: reporter.userId })).toEqual([withReporter.threadId]);
      expect(await listed({ scope: 'employee' })).toEqual([withReporter.threadId]);
      expect(await listed({ scope: 'personal' })).toEqual([own.threadId]);
      expect(await listed({})).toEqual([own.threadId, withReporter.threadId]);

      const team = (await t.member().assistant.threads({})).data.map((thread) => thread.id);

      expect(team).toEqual([withReporter.threadId]);
    });

    it('starts no thread past the employee’s monthly limit, or with one who left', async () => {
      const spent = await teamAgent(t.owner(), 'Spent');

      await t.owner().agents.update({ id: spent.id, monthlyTokenLimit: 100 });
      model.script(() => ({ text: 'Hi', tokens: { prompt: 90, completion: 20 } }));
      await chat(t.owner(), { message: userMessage('Hi'), actsAs: spent.userId });

      await expect(start(t.owner(), spent.userId)).rejects.toMatchObject({
        code: 'LIMIT_EXCEEDED',
      });
      expect((await t.owner().assistant.threads({ actsAs: spent.userId })).data).toHaveLength(1);

      await t.owner().users.disable({ id: spent.userId });

      await expect(start(t.owner(), spent.userId)).rejects.toMatchObject({ status: 404 });
      await expect(start(t.owner(), t.ids.member)).rejects.toMatchObject({ status: 404 });
      await expect(start(t.other(), reporter.userId)).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('scheduleTask', () => {
    it('hires an employee, turns its workflow on, and the schedule runs in a chat', async () => {
      const role = await t
        .owner()
        .roles.create({ name: 'Reporter', permissions: ['contacts.view'] });

      const { result } = await useTool(t.owner(), 'scheduleTask', {
        action: 'create',
        name: 'Daily customers',
        goal: GOAL,
        trigger: DAILY,
        newEmployee: {
          name: 'Customer Reporter',
          instructions: 'You report on customers.',
          role: role.key,
        },
      });

      const { workflow, employee, link } = Scheduled.parse(result);

      expect(employee.created).toBe(true);
      expect(link).toBe(`/ai-team/${employee.id}?tab=workflows`);
      expect(workflow.status).toBe('active');
      expect(Date.parse(workflow.nextRunAt ?? '')).toBeGreaterThan(Date.now());
      expect(await t.owner().agents.get({ id: employee.id })).toMatchObject({
        name: 'Customer Reporter',
        userId: employee.userId,
        key: null,
      });
      expect((await t.owner().users.get({ id: employee.userId })).role).toBe(role.key);

      await adminDb().execute(
        sql`update core_automations set next_run_at = now() - interval '1 minute' where id = ${workflow.id}`,
      );
      model.script(() => ({ text: '3 customers joined.' }));

      expect(await tickAutomations()).toBeGreaterThanOrEqual(1);
      await settle();

      const { data: runs } = await t.owner().automations.runs({ id: workflow.id, limit: 10 });

      expect(runs.map((run) => run.status)).toEqual(['succeeded']);

      const { data } = await t.owner().assistant.threads({ actsAs: employee.userId });

      expect(data.map((thread) => thread.title)).toEqual(['Daily customers']);
      expect(textOf(await follow(t.owner(), data[0]?.id ?? ''))).toBe('3 customers joined.');

      const direct = await t.owner().chat.openDirect({ userIds: [employee.userId] });
      const delivered = (await t.owner().chatMessages.list({ channelId: direct.id })).data;

      expect(delivered).toMatchObject([
        { userId: employee.userId, body: '3 customers joined.', artifacts: [] },
      ]);

      const told = await t.owner().notifications.list({ kind: 'core.automation.finished' });

      expect(told.data).toMatchObject([
        {
          title: 'Daily customers',
          body: '3 customers joined.',
          link: `/ai-team/${employee.id}`,
          entityType: 'automation',
          entityId: workflow.id,
          actorType: 'user',
          actorId: employee.userId,
        },
      ]);

      const [after] = await adminDb()
        .select({ nextRunAt: automations.nextRunAt })
        .from(automations)
        .where(eq(automations.id, workflow.id));

      expect(after?.nextRunAt?.getTime()).toBeGreaterThan(Date.now());
    });

    it('makes nothing when the schedule is wrong or the member may not', async () => {
      const task = {
        action: 'create',
        name: 'Refused',
        goal: GOAL,
        newEmployee: { name: 'Never Hired', instructions: 'You never start.' },
      };

      const wrong = await useTool(t.owner(), 'scheduleTask', {
        ...task,
        trigger: { kind: 'schedule', every: 'minute', interval: 1 },
      });

      const denied = await useTool(t.member(), 'scheduleTask', { ...task, trigger: DAILY });

      expect(wrong.result).toMatchObject({ ok: false, code: 'INVALID_AUTOMATION' });
      expect(denied.result).toMatchObject({
        ok: false,
        code: 'FORBIDDEN',
        permission: 'automations.manage',
      });

      const agents = (await t.owner().agents.list()).data.map((agent) => agent.name);
      const workflows = (await t.owner().automations.list({})).data.map((row) => row.name);

      expect(agents).not.toContain('Never Hired');
      expect(workflows).not.toContain('Refused');
    });
  });

  describe('delegateTask and readEmployeeSessions', () => {
    it('has an employee work in a chat the team sees, and reads it back', async () => {
      model.script(
        byAgent(
          inSteps(
            {
              tool: 'delegateTask',
              input: { agentId: reporter.id, title: 'Count leads', task: 'Count the leads.' },
            },
            { text: 'Reporter counted 7.' },
          ),
          () => ({ text: 'There are 7 leads.' }),
        ),
      );

      const { view } = await chat(t.owner(), { message: userMessage('Have the leads counted') });
      const { threadId, link, answer } = Delegated.parse(resultsOf(view, 'delegateTask')[0]);

      expect(answer).toBe('There are 7 leads.');
      expect(link).toBe(`/ai-team/${reporter.id}?thread=${threadId}`);
      expect(await t.owner().assistant.thread({ id: threadId })).toMatchObject({
        title: 'Count leads',
        actsAs: reporter.userId,
        participants: [{ id: t.ids.owner, messageCount: 1 }],
      });

      const read = async (api: CoreClient, input: Record<string, unknown>) =>
        (await useTool(api, 'readEmployeeSessions', { agentId: reporter.id, ...input })).result;

      for (const api of [t.owner(), t.member()]) {
        expect(await read(api, { limit: 1 })).toMatchObject({
          ok: true,
          threads: [{ id: threadId, title: 'Count leads', link }],
          works: [],
        });
        expect(await read(api, { threadId })).toMatchObject({
          ok: true,
          turns: [
            { role: 'member', text: '[From: owner@acme.mn]\nCount the leads.' },
            { role: 'employee', text: 'There are 7 leads.' },
          ],
        });
      }

      // What the work says shows only while who gave it may see what it was written from.
      const given = {
        orgId: t.ids.org,
        recordType: 'hr.employee',
        askedBy: t.ids.member,
        agentId: reporter.userId,
        threadId,
        status: 'done' as const,
        result: 'Bat owes 5,000.',
      };

      await adminDb()
        .insert(assistantWorks)
        .values([
          { ...given, id: 'work-open', recordId: 'r1', visibleWith: ['contacts.view'] },
          { ...given, id: 'work-hidden', recordId: 'r2', visibleWith: ['org.settings'] },
        ]);

      const { works } = z
        .looseObject({ works: z.array(z.looseObject({ id: z.string() })) })
        .parse(await read(t.member(), {}));

      expect(works.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual([
        expect.objectContaining({ id: 'work-hidden', status: 'done', result: null }),
        expect.objectContaining({ id: 'work-open', status: 'done', result: 'Bat owes 5,000.' }),
      ]);
      expect(works[0]).not.toHaveProperty('visibleWith');

      expect(await read(t.other(), {})).toMatchObject({ ok: false, code: 'NOT_FOUND' });
      expect(await read(t.other(), { threadId })).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    });
  });

  describe('manageMyWorkflows', () => {
    it('lets an employee make, pause and resume its own schedule', async () => {
      const manage = async (input: Record<string, unknown>) =>
        (await useTool(t.owner(), 'manageMyWorkflows', input, reporter.userId)).result;

      const made = Scheduled.parse(
        await manage({ action: 'create', name: 'My report', goal: GOAL, trigger: DAILY }),
      );

      const { id } = made.workflow;

      expect(made.workflow.status).toBe('active');
      expect(made.workflow.nextRunAt).not.toBeNull();
      expect(made.employee).toMatchObject({ id: reporter.id, created: false });

      await manage({ action: 'pause', workflowId: id });
      expect(await statusOf(id)).toBe('paused');

      await manage({ action: 'resume', workflowId: id });
      expect(await statusOf(id)).toBe('active');
    });

    it('refuses another employee’s workflow, and a member who may not manage them', async () => {
      const rival = await teamAgent(t.owner(), 'Rival');

      const { id } = await t.owner().automations.create({
        name: 'Rival work',
        definition: {
          trigger: { kind: 'manual' },
          steps: [{ id: 'ai', type: 'ai', agentId: rival.userId, goal: GOAL }],
        },
      });

      const remove = { action: 'remove', workflowId: id };
      const create = { action: 'create', name: 'Mine', goal: GOAL, trigger: DAILY };
      const own = await useTool(t.owner(), 'manageMyWorkflows', remove, reporter.userId);
      const denied = await useTool(t.member(), 'manageMyWorkflows', create, reporter.userId);

      expect(own.result).toMatchObject({ ok: false, code: 'NOT_FOUND' });
      expect(await statusOf(id)).toBe('draft');
      expect(denied.result).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    });
  });
});
