import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { initialThinkingLevel, resolveThinkingLevel } from '~/modules/assistant/thinkingEffort';
import { chat, errorsOf, follow, resultsOf, textOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, systemOf } from './fakeModel';
import { fakeResponses } from './fakeResponses';
import { locked, POOL_KEY } from './lockedModel';
import { useTwoOrgs } from './support';

const LiveFailure = z.object({
  runFailure: z.object({ reason: z.string() }).optional(),
});

describe('thinkingEffort resolution', () => {
  it('resolves exact and nearest supported levels with higher-effort tie breaking', () => {
    expect(resolveThinkingLevel([], 'high')).toBe('off');
    expect(resolveThinkingLevel(['low', 'high', 'max'], 'low')).toBe('low');
    expect(resolveThinkingLevel(['low', 'high', 'max'], 'medium')).toBe('high');
    expect(resolveThinkingLevel(['low', 'high', 'max'], 'minimal')).toBe('low');
    expect(resolveThinkingLevel(['off', 'high'], 'medium')).toBe('high');
  });

  it('picks chat vs autonomous baselines by model capability', () => {
    expect(initialThinkingLevel('kimi', 'kimi-k3', 'chat')).toBe('low');
    expect(initialThinkingLevel('kimi', 'kimi-k3', 'autonomous')).toBe('high');
    expect(initialThinkingLevel('openai', 'gpt-6-luna', 'chat')).toBe('low');
    expect(initialThinkingLevel('openai', 'gpt-6-luna', 'autonomous')).toBe('medium');
    expect(initialThinkingLevel('openai', 'unknown-model-xyz', 'chat')).toBe('off');
    expect(initialThinkingLevel('openai', 'unknown-model-xyz', 'autonomous')).toBe('off');
  });
});

describe('persistent planner and agent-chosen thinking effort', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let pool: Awaited<ReturnType<typeof fakeResponses>>;
  let kimi: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    pool = await fakeResponses(POOL_KEY);
    kimi = await fakeModel('kimi-plan-test-key');
    Object.assign(config.assistant.endpoints, { kimi: kimi.url });
    await connectProvider(t.owner(), 'kimi-plan-test-key', 'kimi');
  });

  afterAll(async () => {
    Object.assign(config.assistant, { customProviders: [] });
    await pool.close();
    await kimi.close();
  });

  it('persists plan updates, rejects invalid plans cleanly, surfaces unfinished plans on resume, and clears abandoned ones', async () => {
    const prompts: string[] = [];

    kimi.script((request) => {
      prompts.push(systemOf(request));

      const phase = prompts.length;

      if (phase === 1) {
        return {
          tool: 'updatePlan',
          input: {
            title: 'Monthly audit',
            steps: [
              { title: 'Gather invoices', status: 'in_progress' },
              { title: 'Check overdue balances', status: 'pending' },
              { title: 'Summarize findings', status: 'pending' },
            ],
          },
        };
      }

      if (phase === 2) {
        return { tool: 'updatePlan', input: { steps: [] } };
      }

      if (phase === 3) {
        return {
          tool: 'updatePlan',
          input: {
            title: 'Monthly audit',
            steps: [
              { title: 'Gather invoices', status: 'done' },
              { title: 'Check overdue balances', status: 'pending' },
              { title: 'Summarize findings', status: 'pending' },
            ],
          },
        };
      }

      if (phase === 4) {
        return { text: 'Should I include archived customers?' };
      }

      if (phase === 5) {
        return { text: 'Standup is at 10:00.' };
      }

      return { text: 'All set.' };
    });

    const first = await chat(t.owner(), {
      model: 'kimi-k3',
      message: userMessage('Run a monthly audit'),
    });

    expect(textOf(first.view)).toBe('Should I include archived customers?');
    expect(errorsOf(first.view, 'updatePlan')).toHaveLength(1);
    expect(resultsOf(first.view, 'updatePlan')).toHaveLength(3);

    const second = await chat(t.owner(), {
      threadId: first.threadId,
      model: 'kimi-k3',
      message: userMessage('Wait, what time is standup?'),
    });

    expect(textOf(second.view)).toBe('Standup is at 10:00.');

    const third = await chat(t.owner(), {
      threadId: first.threadId,
      model: 'kimi-k3',
      message: userMessage('Thanks!'),
    });

    expect(textOf(third.view)).toBe('All set.');
    expect(prompts).toHaveLength(6);
    expect(prompts[4]).toContain('Unfinished plan (Monthly audit)');
    expect(prompts[4]).toContain('[done] Gather invoices');
    expect(prompts[4]).toContain('[pending] Check overdue balances');
    expect(prompts[5]).toContain('Removed system prompt section "plan".');
  });

  it('keeps an interrupted plan in prompt context after a provider error so follow-up can resume', async () => {
    const prompts: string[] = [];

    kimi.script((request) => {
      prompts.push(systemOf(request));

      const step = prompts.length;

      if (step === 1) {
        return {
          tool: 'updatePlan',
          input: {
            title: 'Cleanup job',
            steps: [
              { title: 'Find duplicate contacts', status: 'done' },
              { title: 'Merge duplicates', status: 'in_progress' },
            ],
          },
        };
      }

      if (step === 2) {
        return { status: 400, error: 'Upstream failure mid-plan' };
      }

      if (step === 3) {
        return {
          tool: 'updatePlan',
          input: {
            title: 'Cleanup job',
            steps: [
              { title: 'Find duplicate contacts', status: 'done' },
              { title: 'Merge duplicates', status: 'done' },
            ],
          },
        };
      }

      return { text: 'Merged all duplicates.' };
    });

    const { threadId } = await t.owner().assistant.send({
      model: 'kimi-k3',
      message: userMessage('Deduplicate contacts'),
    });

    const failedView = await follow(
      t.owner(),
      threadId,
      (view) => LiveFailure.safeParse(view.docs['pi.live']).data?.runFailure !== undefined,
    );

    expect(LiveFailure.safeParse(failedView.docs['pi.live']).data?.runFailure?.reason).toBe(
      'model_error',
    );

    const resumed = await chat(t.owner(), {
      threadId,
      model: 'kimi-k3',
      message: userMessage('Continue from where you stopped'),
    });

    expect(textOf(resumed.view)).toBe('Merged all duplicates.');
    expect(prompts[2]).toContain('Unfinished plan (Cleanup job)');
    expect(prompts[2]).toContain('[in_progress] Merge duplicates');
  });

  it('excludes updatePlan and setThinking from delegated subagents', async () => {
    const seenToolSets: string[][] = [];

    kimi.script((request) => {
      const names = (request.tools ?? []).map((tool) => tool.function.name);

      seenToolSets.push(names);

      if (seenToolSets.length === 1) {
        return {
          tool: 'runSubagent',
          input: { title: 'Quick lookup', task: 'Reply done' },
        };
      }

      return { text: 'Subagent done.' };
    });

    const { view } = await chat(t.owner(), {
      model: 'kimi-k3',
      message: userMessage('Delegate a lookup'),
    });

    expect(textOf(view)).toBe('Subagent done.');
    expect(seenToolSets[0]).toContain('updatePlan');
    expect(seenToolSets[0]).toContain('setThinking');
    expect(seenToolSets[1]).not.toContain('updatePlan');
    expect(seenToolSets[1]).not.toContain('setThinking');
  });

  it('lets the agent adjust thinking effort per turn, resets on next turn, and starts autonomous runs at medium', async () => {
    Object.assign(config.assistant, { customProviders: locked(pool.url) });

    try {
      const owner = t.owner();
      const baseIndex = pool.requests.length;

      let step = 0;

      pool.script(() => {
        step += 1;

        if (step === 1) {
          return { tool: 'setThinking', input: { level: 'high', reason: 'Deep audit' } };
        }

        if (step === 2) {
          return { text: 'Completed audit.' };
        }

        return { text: 'Simple follow-up.' };
      });

      const first = await chat(owner, {
        message: userMessage('Do a deep audit'),
        thinkingLevel: 'max',
      });

      expect(textOf(first.view)).toBe('Completed audit.');

      const second = await chat(owner, {
        threadId: first.threadId,
        message: userMessage('Say hi'),
      });

      expect(textOf(second.view)).toBe('Simple follow-up.');

      const chatRequests = pool.requests.slice(baseIndex);

      expect(chatRequests[0]).toMatchObject({ reasoning: { effort: 'low' } });
      expect(chatRequests[1]).toMatchObject({ reasoning: { effort: 'high' } });
      expect(chatRequests[2]).toMatchObject({ reasoning: { effort: 'low' } });

      const { id } = await owner.agents.create({
        name: 'Analyst',
        instructions: 'Analyze workspace data.',
        access: { areas: {} },
      });

      const autoBase = pool.requests.length;

      pool.script(() => ({ text: 'Autonomous summary.' }));
      const result = await owner.agents.try({ id, text: 'Run weekly analysis' });

      expect(result.answer).toBe('Autonomous summary.');
      expect(pool.requests[autoBase]).toMatchObject({ reasoning: { effort: 'medium' } });
    } finally {
      Object.assign(config.assistant, { customProviders: [] });
    }
  });

  it('returns changeable: false cleanly when the model does not support thinking effort', async () => {
    const plain = await fakeModel(POOL_KEY);

    Object.assign(config.assistant, {
      customProviders: locked(plain.url, { api: 'openai-completions' }),
    });

    try {
      const prompts: string[] = [];

      plain.script((request) => {
        prompts.push(systemOf(request));

        if (prompts.length === 1) {
          return { tool: 'setThinking', input: { level: 'high' } };
        }

        return { text: 'Answered without effort.' };
      });

      const { view } = await chat(t.owner(), { message: userMessage('Try setThinking') });

      expect(textOf(view)).toBe('Answered without effort.');
      expect(prompts.every((prompt) => !prompt.includes('Thinking effort is currently'))).toBe(
        true,
      );
      expect(resultsOf(view, 'setThinking')).toEqual([
        { ok: true, applied: 'off', changeable: false },
      ]);
    } finally {
      Object.assign(config.assistant, { customProviders: [] });
      await plain.close();
    }
  });
});
