import { describe, expect, it } from 'vite-plus/test';
import { resolvePlanView, type TurnPlan } from '../planState';
import { transcriptOf } from '../transcriptRows';

type Fields = Record<string, unknown>;

const member = (id: number, text: string) => ({
  id,
  kind: 'assistant.user',
  data: [{ type: 'text', text }],
});

const said = (id: number, content: Fields[], stopReason = 'stop') => ({
  id,
  kind: 'pi.assistant',
  model: [{ role: 'assistant', content, stopReason }],
});

const call = (id: string, name: string, args: Fields = {}) => ({
  type: 'toolCall',
  id,
  name,
  arguments: args,
});

const toolResult = (
  id: number,
  toolCallId: string,
  toolName: string,
  value: unknown,
  isError = false,
) => ({
  id,
  kind: 'pi.toolResult',
  model: [
    {
      role: 'toolResult',
      toolCallId,
      toolName,
      content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
      isError,
    },
  ],
});

const planResult = (id: number, callId: string, plan: TurnPlan) =>
  toolResult(id, callId, 'updatePlan', { ok: true, plan });

describe('transcriptOf plan extraction and bad endings', () => {
  it('collapses multiple updatePlan calls into one plan and hides succeeded bookkeeping steps from RunTrace', () => {
    const plan1: TurnPlan = {
      title: 'Quarterly report',
      steps: [
        { title: 'Fetch deals', status: 'in_progress' },
        { title: 'Compute totals', status: 'pending' },
      ],
    };

    const plan2: TurnPlan = {
      title: 'Quarterly report',
      steps: [
        { title: 'Fetch deals', status: 'done' },
        { title: 'Compute totals', status: 'in_progress' },
      ],
    };

    const { messages } = transcriptOf({
      entries: [
        member(1, 'Build Q3 report'),
        said(
          2,
          [
            call('t1', 'setThinking', { level: 'high' }),
            call('p1', 'updatePlan', plan1),
            call('c1', 'callApi', { procedure: 'deals.list', input: {} }),
          ],
          'toolUse',
        ),
        toolResult(3, 't1', 'setThinking', { ok: true, applied: 'high' }),
        planResult(4, 'p1', plan1),
        toolResult(5, 'c1', 'callApi', { data: [] }),
        said(6, [call('p2', 'updatePlan', plan2)], 'toolUse'),
        planResult(7, 'p2', plan2),
      ],
      docs: { 'pi.live': { run: { taskId: 1 } } },
    });

    const reply = messages[1];

    expect(reply?.role).toBe('assistant');

    if (reply?.role !== 'assistant') return;

    expect(reply.outcome).toBe('running');
    expect(reply.plan).toEqual(plan2);

    const stepTools = reply.rows.flatMap((row) =>
      row.kind === 'steps' ? row.steps.map((step) => step.tool) : [],
    );

    expect(stepTools).toEqual(['callApi']);
  });

  it('keeps the last valid plan when streaming or failing updatePlan has malformed input', () => {
    const valid: TurnPlan = {
      steps: [
        { title: 'Read contacts', status: 'done' },
        { title: 'Tag VIPs', status: 'in_progress' },
      ],
    };

    const { messages } = transcriptOf({
      entries: [
        member(1, 'Tag VIPs'),
        said(2, [call('p1', 'updatePlan', valid)], 'toolUse'),
        planResult(3, 'p1', valid),
        said(4, [call('p2', 'updatePlan', { steps: [] })], 'toolUse'),
        toolResult(5, 'p2', 'updatePlan', 'steps must have at least 1 item', true),
      ],
      docs: {
        'pi.live': {
          run: { taskId: 1 },
          generation: {
            message: {
              role: 'assistant',
              content: [call('p3', 'updatePlan', { steps: [{ title: '' }] })],
            },
          },
        },
      },
    });

    const reply = messages[1];

    expect(reply?.role).toBe('assistant');

    if (reply?.role !== 'assistant') return;

    expect(reply.plan).toEqual(valid);

    const failedSteps = reply.rows.flatMap((row) =>
      row.kind === 'steps' ? row.steps.filter((step) => step.status === 'failed') : [],
    );

    expect(failedSteps.map((step) => step.tool)).toEqual(['updatePlan']);
  });

  it('preserves stopped outcome on Turn 1 even after Turn 2 clears pi.live.runFailure', () => {
    const plan: TurnPlan = {
      steps: [
        { title: 'Step 1', status: 'done' },
        { title: 'Step 2', status: 'in_progress' },
        { title: 'Step 3', status: 'pending' },
      ],
    };

    const { messages } = transcriptOf({
      entries: [
        member(1, 'Run migration'),
        said(2, [call('p1', 'updatePlan', plan)], 'toolUse'),
        planResult(3, 'p1', plan),
        said(4, [{ type: 'text', text: 'Working...' }], 'aborted'),
        member(5, 'Never mind, say hello'),
        said(6, [{ type: 'text', text: 'Hello!' }], 'stop'),
      ],
      docs: { 'pi.live': {} },
    });

    const turn1 = messages[1];
    const turn2 = messages[3];

    expect(turn1?.role).toBe('assistant');
    expect(turn2?.role).toBe('assistant');

    if (turn1?.role !== 'assistant' || turn2?.role !== 'assistant') return;

    expect(turn1.outcome).toBe('stopped');
    expect(turn1.plan).toEqual(plan);
    expect(turn2.outcome).toBe('done');
    expect(turn2.plan).toBeNull();
  });

  it('detects historical aborted tool calls and turn_limit failures accurately', () => {
    const plan: TurnPlan = {
      steps: [
        { title: 'Fetch data', status: 'done' },
        { title: 'Write report', status: 'in_progress' },
      ],
    };

    const abortedTool = transcriptOf({
      entries: [
        member(1, 'Export'),
        said(2, [call('p1', 'updatePlan', plan), call('c1', 'callApi', {})], 'toolUse'),
        planResult(3, 'p1', plan),
        toolResult(4, 'c1', 'callApi', 'Tool callApi was aborted', true),
        member(5, 'Next'),
        said(6, [{ type: 'text', text: 'Ok' }], 'stop'),
      ],
      docs: {},
    });

    const turnLimit = transcriptOf({
      entries: [
        member(1, 'Loop'),
        said(2, [call('p1', 'updatePlan', plan), call('c1', 'callApi', {})], 'toolUse'),
        planResult(3, 'p1', plan),
        toolResult(4, 'c1', 'callApi', { ok: true }),
      ],
      docs: { 'pi.live': { runFailure: { reason: 'turn_limit', detail: '20 turns' } } },
    });

    const t1 = abortedTool.messages[1];
    const t2 = turnLimit.messages[1];

    expect(t1?.role === 'assistant' && t1.outcome).toBe('stopped');
    expect(t2?.role === 'assistant' && t2.outcome).toBe('failed');
  });

  it('treats work threads ending in finishWork as done rather than failed', () => {
    const { messages } = transcriptOf({
      entries: [
        member(1, 'Assigned task'),
        said(
          2,
          [
            call('r1', 'reportSteps', {
              steps: [
                { title: 'Inspect record', done: true },
                { title: 'Apply fix', done: true },
              ],
            }),
            call('f1', 'finishWork', { outcome: 'done', summary: 'Fixed' }),
          ],
          'toolUse',
        ),
        toolResult(3, 'r1', 'reportSteps', { shown: 2 }),
        toolResult(4, 'f1', 'finishWork', { finished: 'done' }),
      ],
      docs: {},
    });

    const reply = messages[1];

    expect(reply?.role).toBe('assistant');

    if (reply?.role !== 'assistant') return;

    expect(reply.outcome).toBe('done');
    expect(reply.plan?.steps).toEqual([
      { title: 'Inspect record', status: 'done' },
      { title: 'Apply fix', status: 'done' },
    ]);
  });
});

describe('resolvePlanView bad-ending reconciliation', () => {
  const sample: TurnPlan = {
    title: 'Sync accounts',
    steps: [
      { title: 'Read accounts', status: 'done' },
      { title: 'Update billing', status: 'in_progress' },
      { title: 'Notify owner', status: 'pending' },
    ],
  };

  it('never leaves an in_progress step spinning on stopped, failed, or forgotten-tick completions', () => {
    const stopped = resolvePlanView(sample, 'stopped');

    expect(stopped.state).toBe('stopped');
    expect(stopped.defaultOpen).toBe(true);
    expect(stopped.activeStep).toBeNull();
    expect(stopped.steps.map((step) => step.status)).toEqual(['done', 'stopped', 'pending']);

    const failed = resolvePlanView(sample, 'failed');

    expect(failed.state).toBe('interrupted');
    expect(failed.defaultOpen).toBe(true);
    expect(failed.steps.map((step) => step.status)).toEqual(['done', 'interrupted', 'pending']);

    const forgotten = resolvePlanView(sample, 'done');

    expect(forgotten.state).toBe('incomplete');
    expect(forgotten.defaultOpen).toBe(true);
    expect(forgotten.steps.map((step) => step.status)).toEqual(['done', 'incomplete', 'pending']);
  });

  it('distinguishes clean completion, paused plans, explicit failures, and all-skipped plans', () => {
    const done = resolvePlanView(
      {
        steps: [
          { title: 'One', status: 'done' },
          { title: 'Two', status: 'skipped', note: 'Already up to date' },
        ],
      },
      'done',
    );

    expect(done.state).toBe('completed');
    expect(done.defaultOpen).toBe(false);
    expect(done.doneCount).toBe(1);

    const paused = resolvePlanView(
      {
        steps: [
          { title: 'One', status: 'done' },
          { title: 'Two', status: 'pending' },
        ],
      },
      'done',
    );

    expect(paused.state).toBe('paused');
    expect(paused.defaultOpen).toBe(true);

    const explicitFail = resolvePlanView(
      {
        steps: [
          { title: 'One', status: 'done' },
          { title: 'Two', status: 'failed', note: 'Missing permission' },
        ],
      },
      'done',
    );

    expect(explicitFail.state).toBe('failed');
    expect(explicitFail.defaultOpen).toBe(true);
    expect(explicitFail.failedCount).toBe(1);

    const allSkipped = resolvePlanView(
      {
        steps: [
          { title: 'One', status: 'skipped' },
          { title: 'Two', status: 'skipped' },
        ],
      },
      'done',
    );

    expect(allSkipped.state).toBe('skipped');
    expect(allSkipped.doneCount).toBe(0);
  });
});
