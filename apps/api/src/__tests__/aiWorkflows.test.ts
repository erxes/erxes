import { automations } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { follow } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel } from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0031';

const GOAL = 'A report on customers added in the last 7 days';

describe('AI workflows', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let employeeId = '';
  let agentId = '';

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    ({ id: employeeId, userId: agentId } = await teamAgent(t.owner(), 'Reporter'));
  });

  afterAll(() => model.close());

  const aiWorkflow = (name: string, goal = GOAL, employee = agentId) =>
    t.owner().automations.create({
      name,
      definition: {
        trigger: { kind: 'manual' },
        steps: [{ id: 'ai', type: 'ai', agentId: employee, goal }],
      },
    });

  const startOnce = async (id: string) => {
    await t.owner().automations.start({ id });
    await settle();

    const [run] = (await t.owner().automations.runs({ id, limit: 10 })).data;

    if (!run) throw new Error('no run started');

    return t.owner().automations.run({ runId: run.id });
  };

  const runOnce = async (id: string) => {
    await t.owner().automations.activate({ id });

    return startOnce(id);
  };

  it('is listed as an AI workflow, apart from flows', async () => {
    const { id } = await aiWorkflow('Listed');

    const { data } = await t.owner().automations.list({});

    expect(data.find((item) => item.id === id)?.kind).toBe('ai');
    expect(data.filter((item) => item.id !== id).every((item) => item.kind === 'flow')).toBe(true);
  });

  it('has the AI employee do the goal as the member, in a chat the team sees', async () => {
    model.script(() => ({ text: '12 customers joined this week.' }));

    const { id } = await aiWorkflow('Weekly customers');
    const { run, steps } = await runOnce(id);

    expect(run.status).toBe('succeeded');

    const output = steps.find((step) => step.stepId === 'ai')?.output;
    const { threadId } = z.object({ threadId: z.string() }).parse(output);

    expect(output).toEqual({
      answer: '12 customers joined this week.',
      threadId,
      link: `/ai-team/${employeeId}?thread=${threadId}`,
    });

    const shown = { title: 'Weekly customers', userId: t.ids.owner };

    await expect(t.owner().assistant.thread({ id: threadId })).resolves.toMatchObject(shown);
    await expect(t.member().assistant.thread({ id: threadId })).resolves.toMatchObject(shown);
    await expect(t.other().assistant.thread({ id: threadId })).rejects.toMatchObject({
      status: 404,
    });

    const view = await follow(t.owner(), threadId);

    expect(view.entries.find((entry) => entry.kind === 'assistant.user')?.data).toEqual([
      { type: 'data-automation', data: { id: run.automationId, name: 'Weekly customers' } },
      { type: 'text', text: GOAL },
    ]);
    expect(JSON.stringify(model.chats().at(-1)?.messages.at(-1))).toContain(
      'nobody is there to answer',
    );
  });

  const toldOf = async (id: string) =>
    (await t.owner().notifications.list({ kind: 'core.automation.finished' })).data.filter(
      (notification) => notification.entityId === id,
    );

  it('tells the member it finished with the start of the answer as plain text', async () => {
    const answer = [
      '## Weekly report',
      '',
      '**12 customers** joined, see [the list](/contacts) and `total_count`.',
      '- Top one: [[ref:k2Xp9aQ0vB7LmN4rT]] Bold',
      '',
      '| Source | New |',
      '| --- | ---: |',
      '| Website | 9 |',
      '',
      '<a2ui>\nroot = Stat("New customers", "12")\n</a2ui>',
      '',
      'Most came from the website. '.repeat(10),
    ].join('\n');

    model.script(() => ({ text: answer }));

    const { id } = await aiWorkflow('Plain notice');

    expect((await runOnce(id)).run.status).toBe('succeeded');

    const [told, ...more] = await toldOf(id);

    expect(more).toEqual([]);
    expect(told?.body).toMatch(
      /^Weekly report 12 customers joined, see the list and total_count\. Top one: Bold Source New Website 9 Most came from the website\. .*…$/,
    );
    expect(told?.body?.length).toBeLessThanOrEqual(180);
    expect(
      (await t.member().notifications.list({ kind: 'core.automation.finished' })).data,
    ).toEqual([]);
  });

  it('fails the run on the first failed answer instead of asking the model again', async () => {
    model.script(() => ({ status: 500, error: 'model is down' }));

    const { id } = await aiWorkflow('Broken report');
    const { run } = await runOnce(id);

    expect(run.status).toBe('failed');
    expect(await toldOf(id)).toEqual([]);
  });

  it('turns on only with an active AI employee on the team', async () => {
    const noEmployee = await aiWorkflow('No employee', GOAL, '');
    const gone = await aiWorkflow('Gone employee', GOAL, t.ids.member);

    await expect(t.owner().automations.activate({ id: noEmployee.id })).rejects.toMatchObject({
      code: 'INVALID_AUTOMATION',
      message: 'Choose an AI employee',
    });
    await expect(t.owner().automations.activate({ id: gone.id })).rejects.toMatchObject({
      code: 'INVALID_AUTOMATION',
    });
  });

  it('runs with no extra goal using the AI employee’s own instructions', async () => {
    model.script(() => ({ text: 'Triaged from instructions.' }));

    const { id } = await aiWorkflow('Pure workflow', '');
    const { run, steps } = await runOnce(id);

    expect(run.status).toBe('succeeded');

    const output = steps.find((step) => step.stepId === 'ai')?.output;
    const { threadId } = z.object({ threadId: z.string() }).parse(output);
    const view = await follow(t.owner(), threadId);

    expect(view.entries.find((entry) => entry.kind === 'assistant.user')?.data).toEqual([
      { type: 'data-automation', data: { id: run.automationId, name: 'Pure workflow' } },
    ]);
    expect(JSON.stringify(model.chats().at(-1)?.messages.at(-1))).toContain(
      'Follow your instructions for what started this.',
    );
  });

  it('fails its run when the AI employee leaves the team after it was turned on', async () => {
    const leaver = await teamAgent(t.owner(), 'Leaver');
    const { id } = await aiWorkflow('Left', GOAL, leaver.userId);

    await t.owner().automations.activate({ id });
    await t.owner().users.disable({ id: leaver.userId });

    const { run } = await startOnce(id);

    expect(run.status).toBe('failed');
    expect(run.error).toContain('The AI employee or its member is not active');
  });

  it('tells who manages automations when the member who turned it on has left', async () => {
    const { id } = await aiWorkflow('Orphaned report');

    await t.owner().automations.activate({ id });
    await adminDb()
      .update(automations)
      .set({ activatedBy: t.ids.disabled })
      .where(eq(automations.id, id));

    const { run } = await startOnce(id);
    const told = await t.owner().notifications.list({ kind: 'core.automation.failed' });

    expect(run.status).toBe('failed');
    expect(run.error).toContain('no longer active');
    expect(told.data.filter((entry) => entry.entityId === id).map((entry) => entry.title)).toEqual([
      '“Orphaned report” failed',
    ]);
  });

  it('never mixes an AI employee step with flow steps', async () => {
    const step = { id: 'ai', type: 'ai' as const, agentId, goal: GOAL };
    const note = { id: 'note', type: 'action' as const, action: 'core.note.add', input: {} };

    await expect(
      t.owner().automations.create({
        name: 'Mixed',
        definition: { trigger: { kind: 'manual' }, steps: [step, note] },
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      t.owner().automations.create({
        name: 'Branched',
        definition: {
          trigger: { kind: 'manual' },
          steps: [
            {
              id: 'if',
              type: 'branch',
              conditions: { match: 'all', rules: [] },
              then: [step],
              else: [],
            },
          ],
        },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('no longer offers Ask an agent among flow actions', async () => {
    const { actions } = await t.owner().automations.catalog({});

    expect(actions.map((action) => action.type)).not.toContain('core.assistant.ask');
  });

  it('keeps another organisation out', async () => {
    const { id } = await aiWorkflow('Private');

    await expect(t.other().automations.get({ id })).rejects.toMatchObject({ status: 404 });
  });
});
