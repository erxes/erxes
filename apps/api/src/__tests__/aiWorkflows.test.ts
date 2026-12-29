import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { loggedEmails } from '~/modules/email/email';
import { chat, follow, resultsOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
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

  it('has the AI employee deliver the result in direct chat and notify the member', async () => {
    model.script(() => ({ text: 'Weekly customers ran: 12 customers joined this week.' }));

    const { id } = await aiWorkflow('Weekly customers');
    const { run, steps } = await runOnce(id);

    expect(run.status).toBe('succeeded');

    const output = steps.find((step) => step.stepId === 'ai')?.output;

    const { threadId, channelId, messageId } = z
      .object({ threadId: z.string(), channelId: z.string(), messageId: z.string() })
      .parse(output);

    expect(output).toEqual({
      answer: 'Weekly customers ran: 12 customers joined this week.',
      threadId,
      channelId,
      messageId,
      link: `/ai-team/${employeeId}`,
    });

    const direct = await t.owner().chat.openDirect({ userIds: [agentId] });

    expect(direct.id).toBe(channelId);
    expect((await t.owner().chatMessages.list({ channelId })).data).toMatchObject([
      {
        id: messageId,
        userId: agentId,
        automationId: id,
        automationName: 'Weekly customers',
        automationSchedule: null,
        body: 'Weekly customers ran: 12 customers joined this week.',
        artifacts: [],
      },
    ]);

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
    const lastChat = model.chats().at(-1)?.messages ?? [];
    const systemPrompt = JSON.stringify(lastChat.filter((message) => message.role === 'system'));
    const userPrompt = JSON.stringify(lastChat.at(-1));

    expect(systemPrompt).not.toContain('<a2ui>');
    expect(systemPrompt).not.toContain('When the member asks for a file to keep');
    expect(userPrompt).toContain('direct chat');
    expect(userPrompt).toContain('no Markdown tables');

    const schedule = { every: 'week' as const, weekdays: [1], at: '09:00' };

    await t.owner().automations.update({
      id,
      definition: {
        trigger: { kind: 'schedule', ...schedule },
        steps: [{ id: 'ai', type: 'ai', agentId, goal: GOAL }],
      },
    });
    model.script(() => ({ text: 'Still 12 customers this week, no changes.' }));
    expect((await startOnce(id)).run.status).toBe('succeeded');
    expect((await t.owner().chatMessages.list({ channelId })).data[0]).toMatchObject({
      automationId: id,
      automationName: 'Weekly customers',
      automationSchedule: schedule,
    });
    expect(JSON.stringify(model.chats().at(-1)?.messages.at(-1))).toContain(
      'Weekly customers ran: 12 customers joined this week.',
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

  it('strips stray interface blocks, refuses separate HTML reports, and sends optional email', async () => {
    let triedReport = false;

    model.script(() => {
      if (!triedReport) {
        triedReport = true;

        return {
          tool: 'createArtifact',
          input: {
            format: 'report',
            title: 'Pipeline report',
            description: 'Separate HTML report',
            content: '<a2ui>\nsurface("r")\nroot = Stat("Leads", "2")\n</a2ui>',
          },
        };
      }

      return {
        text: 'Pipeline summary ran: two new leads joined today.\n\n<a2ui>\nsurface("bad")\nroot = Gauge("New leads", "2")\n</a2ui>',
      };
    });

    loggedEmails.length = 0;

    await t.owner().notifications.updateSettings({
      email: true,
      groups: { automations: 'email' },
    });

    try {
      const { id } = await aiWorkflow('Chat only and email');
      const { run, steps } = await runOnce(id);

      expect(run.status).toBe('succeeded');

      const { channelId, messageId } = z
        .object({ channelId: z.string(), messageId: z.string() })
        .parse(steps.find((step) => step.stepId === 'ai')?.output);

      const posted = (await t.owner().chatMessages.list({ channelId })).data.find(
        (message) => message.id === messageId,
      );

      expect(posted?.body).toBe('Pipeline summary ran: two new leads joined today.');
      expect(posted?.artifacts).toEqual([]);

      const [told] = await toldOf(id);

      expect(told).toMatchObject({
        title: 'Chat only and email',
        body: 'Pipeline summary ran: two new leads joined today.',
        link: `/ai-team/${employeeId}`,
      });
      const emailed = loggedEmails.find((mail) => mail.subject === 'Chat only and email');

      expect(emailed?.text).toContain('Pipeline summary ran: two new leads joined today.');
      expect(emailed?.text).toContain(`/ai-team/${employeeId}`);
    } finally {
      await t.owner().notifications.updateSettings({ groups: { automations: 'inbox' } });
    }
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

  it('auto-activates a draft AI workflow on scheduleTask run_now and runs it immediately', async () => {
    const draft = await aiWorkflow('Draft then run');

    expect(draft.status).toBe('draft');

    let called = false;

    model.script((request) => {
      if (request.tools?.some((tool) => tool.function.name === 'scheduleTask')) {
        if (!called) {
          called = true;

          return { tool: 'scheduleTask', input: { action: 'run_now', workflowId: draft.id } };
        }

        return { text: 'Started.' };
      }

      return { text: 'Manual run finished.' };
    });

    const { view } = await chat(t.owner(), { message: userMessage('Run Draft then run now') });

    await settle();

    expect(resultsOf(view, 'scheduleTask')[0]).toMatchObject({
      ok: true,
      workflow: { id: draft.id, status: 'active' },
      started: { started: 1, skipped: 0, continuing: false },
    });
    expect((await t.owner().automations.runs({ id: draft.id, limit: 5 })).data).toMatchObject([
      { status: 'succeeded' },
    ]);
  });
});
