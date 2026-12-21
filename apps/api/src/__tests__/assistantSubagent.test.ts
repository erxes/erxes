import { aiUsage } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, follow, resultsOf, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { type ChatRequest, connectProvider, fakeModel, textOf } from './fakeModel';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0093';

const DOWNLOAD_PATH = /^\/core\/v1\/files\/[\w-]+\/download\?download=1$/;

/** What runSubagent answers a task that ended: the files it saved come with their links. */
const Delegated = z.array(
  z.object({
    ok: z.literal(true),
    title: z.string(),
    answer: z.string(),
    writtenFiles: z.array(
      z.object({ path: z.string(), downloadPath: z.string().regex(DOWNLOAD_PATH) }),
    ),
    mayHaveChanged: z.literal(true).optional(),
  }),
);

const systemText = (request: ChatRequest) =>
  request.messages
    .filter((message) => message.role === 'system')
    .map((message) => textOf(message.content))
    .join('\n');

const isSubagentRequest = (request: ChatRequest) =>
  systemText(request).includes('You are running as a delegated subagent');

const userText = (request: ChatRequest) =>
  textOf(request.messages.findLast((message) => message.role === 'user')?.content ?? null);

const toolNames = (request: ChatRequest) => (request.tools ?? []).map((tool) => tool.function.name);

const toolCount = (request: ChatRequest) =>
  request.messages.filter((message) => message.role === 'tool').length;

describe('assistant durable subagents', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let actsAs = '';

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await t.owner().assistant.updateSettings({ codeMode: true });

    const { id, userId } = await teamAgent(t.owner(), 'Contact keeper', {
      areas: { contacts: 'write', files: 'read' },
    });

    await t.owner().agents.update({ id, web: true });
    actsAs = userId;
  });

  afterAll(() => model.close());

  it('delegates to a read-only subagent by default, shares workspace, strips restricted tools, and records usage', async () => {
    let childTools: string[] = [];

    model.script((request) => {
      const isChild = isSubagentRequest(request);

      if (isChild) {
        childTools = toolNames(request);

        const done = toolCount(request);

        if (done === 0) {
          return {
            tool: 'callApi',
            input: { procedure: 'customers.create', input: { firstName: 'Blocked' } },
          };
        }

        if (done === 1) {
          return {
            tool: 'runCode',
            input: {
              code: `
                const write = await callApi('customers.create', { firstName: 'BlockedCode' });
                await workspace.writeJson('analysis/summary.json', { blocked: write.code });
                return write.code;
              `,
            },
          };
        }

        return { text: 'Saved analysis summary.', tokens: { prompt: 25, completion: 7 } };
      }

      const done = toolCount(request);

      if (done === 0) {
        return {
          tool: 'runSubagent',
          input: {
            title: 'Audit contacts',
            task: 'Try creating a customer and save analysis/summary.json.',
          },
        };
      }

      if (done === 1) {
        return { tool: 'readFile', input: { path: 'analysis/summary.json' } };
      }

      return { text: 'Finished audit.' };
    });

    const beforeUsage = (await adminDb().select().from(aiUsage).where(eq(aiUsage.orgId, t.ids.org)))
      .length;

    const { view } = await chat(
      t.owner(),
      { actsAs, model: 'kimi-k3', message: userMessage('Delegate audit') },
      undefined,
      30_000,
    );

    expect(childTools.toSorted((a, b) => a.localeCompare(b))).toEqual([
      'callApi',
      'deleteWorkspace',
      'listWorkspace',
      'loadSkill',
      'readFile',
      'readWebPage',
      'runCode',
      'searchApi',
      'webSearch',
      'writeWorkspace',
    ]);

    const [audit] = Delegated.parse(resultsOf(view, 'runSubagent'));

    expect(audit).toMatchObject({ title: 'Audit contacts', answer: 'Saved analysis summary.' });
    expect(audit?.writtenFiles.map((file) => file.path)).toEqual(['analysis/summary.json']);
    expect(JSON.stringify(resultsOf(view, 'readFile'))).toContain('CHANGES_DATA');

    const customers = await t.owner().customers.list({});

    expect(customers.data.map(({ firstName }) => firstName)).not.toContain('Blocked');
    expect(customers.data.map(({ firstName }) => firstName)).not.toContain('BlockedCode');

    const afterUsage = (await adminDb().select().from(aiUsage).where(eq(aiUsage.orgId, t.ids.org)))
      .length;

    expect(afterUsage).toBeGreaterThan(beforeUsage);
  });

  it('allows writes when allowWrites is true and runs parallel subagents cleanly', async () => {
    model.script((request) => {
      if (isSubagentRequest(request)) {
        const prompt = userText(request);
        const done = toolCount(request);

        if (prompt.includes('Task A')) {
          if (done === 0) {
            return {
              tool: 'callApi',
              input: { procedure: 'customers.create', input: { firstName: 'Delegated' } },
            };
          }

          if (done === 1) {
            return {
              tool: 'writeWorkspace',
              input: { path: 'parallel/a.txt', content: 'from A' },
            };
          }

          return { text: 'A done' };
        }

        if (done === 0) {
          return {
            tool: 'writeWorkspace',
            input: { path: 'parallel/b.txt', content: 'from B' },
          };
        }

        return { text: 'B done' };
      }

      if (toolCount(request) === 0) {
        return {
          tools: [
            {
              tool: 'runSubagent',
              input: {
                title: 'Task A',
                task: 'Task A: create a customer and write parallel/a.txt',
                allowWrites: true,
              },
            },
            {
              tool: 'runSubagent',
              input: { title: 'Task B', task: 'Task B: write parallel/b.txt' },
            },
          ],
        };
      }

      return { text: 'Both complete.' };
    });

    const { view } = await chat(
      t.owner(),
      { actsAs, model: 'kimi-k3', message: userMessage('Run A and B') },
      undefined,
      30_000,
    );

    const delegated = Delegated.parse(resultsOf(view, 'runSubagent'));
    const taskA = delegated.find((item) => item.title === 'Task A');
    const taskB = delegated.find((item) => item.title === 'Task B');

    expect(delegated).toHaveLength(2);
    expect(taskA?.writtenFiles.map((file) => file.path)).toEqual(['parallel/a.txt']);
    expect(taskB?.writtenFiles.map((file) => file.path)).toEqual(['parallel/b.txt']);
    expect(taskA?.mayHaveChanged).toBe(true);
    expect(taskB?.mayHaveChanged).toBeUndefined();

    const customers = await t.owner().customers.list({});

    expect(customers.data.map(({ firstName }) => firstName)).toContain('Delegated');
  });

  it('bounds looping subagents with maxTurns and fails the child without failing the parent', async () => {
    model.script((request) => {
      if (isSubagentRequest(request)) {
        return { tool: 'listWorkspace', input: {} };
      }

      return toolCount(request) === 0
        ? {
            tool: 'runSubagent',
            input: { title: 'Loop', task: 'Loop forever', maxTurns: 2 },
          }
        : { text: 'Handled child failure.' };
    });

    const { view } = await chat(
      t.owner(),
      { actsAs, model: 'kimi-k3', message: userMessage('Run looping child') },
      undefined,
      30_000,
    );

    expect(resultsOf(view, 'runSubagent')).toEqual([
      expect.objectContaining({ ok: false, code: 'SUBAGENT_FAILED', reason: 'turn_limit' }),
    ]);
  });

  it('aborts an in-flight subagent cleanly when the parent thread is stopped', async () => {
    model.script((request) => {
      if (isSubagentRequest(request)) {
        return { text: 'Slow answer', delayMs: 10_000 };
      }

      return toolCount(request) === 0
        ? { tool: 'runSubagent', input: { title: 'Slow', task: 'Wait slowly' } }
        : { text: 'Should not finish.' };
    });

    const before = model.chats().length;

    const { threadId } = await t.owner().assistant.send({
      actsAs,
      model: 'kimi-k3',
      message: userMessage('Start slow child'),
    });

    await expect.poll(() => model.chats().slice(before).some(isSubagentRequest)).toBe(true);

    const started = Date.now();

    await t.owner().assistant.stopThread({ id: threadId });
    await follow(t.owner(), threadId, (view) => {
      const live = z.looseObject({ run: z.unknown().optional() }).safeParse(view.docs['pi.live']);

      return live.success && live.data.run === undefined;
    });

    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
