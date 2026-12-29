import {
  defineDoc,
  defineTask,
  GenerationTask,
  hook,
  LiveDoc,
  runEndTask,
  section,
} from '@earendil-works/pi-durable';
import { ASSISTANT_PLAN_STATUSES } from '@erxes/core-db/assistantEnums';
import { z } from 'zod';
import { agentTool } from '~/modules/agents/tool';

const PLAN_DOC_KIND = 'erxes.plan';

const PlanStepInput = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .describe('Short imperative step label in the member’s language (2–8 words)'),
  status: z
    .enum(ASSISTANT_PLAN_STATUSES)
    .describe('Step state: pending, in_progress, done, failed, or skipped'),
  note: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Optional short reason when a step failed, was skipped, or is waiting on something'),
});

type PlanStep = z.infer<typeof PlanStepInput>;

type PlanStepStatus = PlanStep['status'];

type StoredPlan = {
  /** First entry id of the run that wrote this plan, scoping it to that run. */
  runFirst: number | null;
  title?: string;
  steps: PlanStep[];
  updatedAt: string;
};

const CHECKPOINT_EVERY_DELTAS = 10;

const PlanDoc = defineDoc<StoredPlan>({
  kind: PLAN_DOC_KIND,
  version: 1,
  scope: 'conversation',
  history: 'latest',
  fork: 'current',
  initial: () => ({ runFirst: null, steps: [], updatedAt: '' }),
  checkpointWhen: (_value, _ops, info) => info.deltasSinceBase >= CHECKPOINT_EVERY_DELTAS,
});

const UpdatePlanInput = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .optional()
    .describe('Optional short title for the overall plan'),
  steps: z
    .array(PlanStepInput)
    .min(1)
    .max(12)
    .describe('The full ordered step list every time (replaces the previous list)'),
});

export const PLAN_INSTRUCTIONS = `For multi-step work (3 or more distinct steps, such as cross-source reports, bulk updates, investigations, or setting up workflows), maintain a live checklist with updatePlan. Skip updatePlan for greetings, simple answers, or 1–2 tool lookups. Always pass the full ordered list in the member's language: mark active step(s) in_progress, mark a step done only after tool results confirm it, and mark blocked or unneeded steps failed or skipped with a brief note. Before finishing your reply, update the plan so completed steps are done and nothing finished stays in_progress; if you pause to ask the member before continuing, mark finished work done and leave later steps pending.`;

const STATUS_MARK: Record<PlanStepStatus, string> = {
  done: '[done]',
  in_progress: '[in_progress]',
  pending: '[pending]',
  failed: '[failed]',
  skipped: '[skipped]',
};

/** Keeps the current task's structured checklist in sync across turns, stops, and compactions. */
export const updatePlanTool = agentTool({
  name: 'updatePlan',
  description:
    'Show and update a concise live checklist of steps for multi-step work (3+ steps). Send the full ordered list each time; skip for quick 1–2 step answers.',
  input: UpdatePlanInput,
  replay: 'safe',
  execute: async ({ title, steps }, { api, context }) => {
    const normalized: PlanStep[] = steps.map((step) => ({
      title: step.title,
      status: step.status,
      ...(step.note ? { note: step.note } : {}),
    }));

    const updatedAt = new Date().toISOString();

    await api.commit(async (tx) => {
      const live = await tx.doc(LiveDoc, api.conversationId);
      const doc = await tx.doc(PlanDoc, api.conversationId);

      doc.runFirst = live.run?.first ?? null;

      if (title) doc.title = title;
      else delete doc.title;

      doc.steps = normalized;
      doc.updatedAt = updatedAt;
    }, context);

    return {
      ok: true as const,
      plan: {
        ...(title ? { title } : {}),
        steps: normalized,
      },
    };
  },
});

const hasOpenStep = (steps: readonly PlanStep[]) =>
  steps.some((step) => step.status === 'pending' || step.status === 'in_progress');

/** Re-surfaces an unfinished plan after compaction, stop, turn limit, or follow-up message. */
export const planSection = section(
  'plan',
  async ({ conversationId, read }, context) => {
    const stored = await read.snapshot(PlanDoc, conversationId, context);

    if (!stored || !stored.steps.length || !hasOpenStep(stored.steps)) return undefined;

    const heading = stored.title ? `Unfinished plan (${stored.title})` : 'Unfinished plan';

    const lines = stored.steps.map(
      (step, index) =>
        `${index + 1}. ${STATUS_MARK[step.status]} ${step.title}${step.note ? ` — ${step.note}` : ''}`,
    );

    return `${heading}:\n${lines.join('\n')}\nContinue this plan with updatePlan if the member is continuing the same task, or replace it if they started a different task.`;
  },
  { tag: false },
);

/** Durable run-end task that clears an abandoned plan from an earlier run. */
export const ClearPlanTask = defineTask<Record<string, never>, { phase: 'clear' }, null>({
  name: 'erxes.plan.clear',
  version: 1,
  initial: () => ({ phase: 'clear' }),
  phases: {
    clear: async (_task, runtime, context) => {
      await runtime.commit(async (tx) => {
        const doc = await tx.doc(PlanDoc, runtime.conversationId);

        doc.runFirst = null;
        delete doc.title;
        doc.steps = [];
        doc.updatedAt = new Date().toISOString();

        return { status: 'terminal', outcome: { status: 'completed', result: null } };
      }, context);
    },
  },
  abort: async () => undefined,
});

/** Clears an earlier turn's plan once a later turn finishes normally without touching it. */
export const planCleanupHook = hook(GenerationTask, {
  afterRun: async (run, api, context) => {
    const stored = await api.snapshot(PlanDoc, api.conversationId, context);

    if (!stored?.steps.length || stored.runFirst === null || stored.runFirst === run.first) {
      return undefined;
    }

    return { tasks: [runEndTask(ClearPlanTask, {})] };
  },
});
