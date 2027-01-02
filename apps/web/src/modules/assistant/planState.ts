import { AssistantPlanStepStatus } from '@erxes/core-contract';
import { z } from 'zod';
import type { Step, ToolCall, ToolResult } from './toolSteps';

type PlanStepStatus = AssistantPlanStepStatus;

const PlanStepSchema = z.object({
  title: z.string().trim().min(1).max(120),
  status: AssistantPlanStepStatus,
  note: z.string().trim().min(1).max(200).optional(),
});

const PlanPayload = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  steps: z.array(PlanStepSchema).min(1).max(12),
});

export type TurnPlan = z.infer<typeof PlanPayload>;

const UpdatePlanOutput = z.object({
  ok: z.literal(true),
  plan: PlanPayload,
});

const LegacyWorkSteps = z.object({
  steps: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120),
        done: z.boolean(),
        skipped: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(12),
});

export type TurnOutcome = 'running' | 'done' | 'stopped' | 'failed';

export type DisplayStepStatus =
  | 'done'
  | 'in_progress'
  | 'pending'
  | 'failed'
  | 'skipped'
  | 'stopped'
  | 'interrupted'
  | 'incomplete';

export interface ResolvedPlanStep {
  key: string;
  title: string;
  status: DisplayStepStatus;
  note?: string;
}

export type PlanStateKind =
  | 'running'
  | 'completed'
  | 'skipped'
  | 'stopped'
  | 'interrupted'
  | 'failed'
  | 'paused'
  | 'incomplete';

export interface ResolvedPlan {
  title?: string;
  state: PlanStateKind;
  steps: ResolvedPlanStep[];
  doneCount: number;
  failedCount: number;
  skippedCount: number;
  total: number;
  activeStep: string | null;
  defaultOpen: boolean;
}

const PLAN_TOOLS = new Set(['updatePlan', 'reportSteps']);

const QUIET_TRACE_TOOLS = new Set(['updatePlan', 'reportSteps', 'setThinking']);

/** Tools that intentionally end a run after their tool result without another model reply. */
const TERMINATING_TOOLS = new Set(['askTeam', 'finishWork']);

const ABORTED_TOOL_TEXT = /\bwas aborted\b/i;

export const isPlanTool = (name: string) => PLAN_TOOLS.has(name);

/** Hide succeeded bookkeeping calls from RunTrace while surfacing any failed call. */
export const isHiddenTraceStep = (step: Step) =>
  step.status !== 'failed' && QUIET_TRACE_TOOLS.has(step.tool);

export const isTerminatingTool = (name: string) => TERMINATING_TOOLS.has(name);

export const isAbortedToolResult = (result: ToolResult) =>
  result.isError &&
  result.content.some(
    (part) =>
      part.type === 'text' &&
      typeof part['text'] === 'string' &&
      ABORTED_TOOL_TEXT.test(part['text']),
  );

const fromLegacySteps = (
  steps: z.infer<typeof LegacyWorkSteps>['steps'],
  running: boolean,
): TurnPlan => {
  let activated = false;

  return {
    steps: steps.map((step) => {
      if (step.done) return { title: step.title, status: 'done' };

      if (step.skipped) return { title: step.title, status: 'skipped' };

      if (running && !activated) {
        activated = true;

        return { title: step.title, status: 'in_progress' };
      }

      return { title: step.title, status: 'pending' };
    }),
  };
};

/**
 * Extracts a validated plan snapshot from a single `updatePlan` or `reportSteps` call.
 * Returns `null` for malformed streaming args or errored calls so an earlier valid plan stays intact.
 */
export const planFromCall = (
  call: ToolCall,
  result: ToolResult | undefined,
  output: unknown,
  running: boolean,
): TurnPlan | null => {
  if (call.name === 'updatePlan') {
    if (result) {
      return result.isError ? null : (UpdatePlanOutput.safeParse(output).data?.plan ?? null);
    }

    return PlanPayload.safeParse(call.arguments).data ?? null;
  }

  if (call.name === 'reportSteps') {
    if (result?.isError) return null;

    const parsed = LegacyWorkSteps.safeParse(call.arguments).data;

    return parsed ? fromLegacySteps(parsed.steps, running) : null;
  }

  return null;
};

export interface TurnOutcomeInput {
  running: boolean;
  last: boolean;
  runFailureReason: string | undefined;
  lastStopReason: string | undefined;
  lastModelRole: 'assistant' | 'toolResult' | null;
  hasUnresolvedCalls: boolean;
  hasAbortedTool: boolean;
  /** A tool result ends the turn as it should: the tool closes it, or the member's words came in. */
  endedOnTool: boolean;
}

/** Classifies a turn's real lifecycle state for both live and historical turns. */
export const turnOutcomeOf = ({
  running,
  last,
  runFailureReason,
  lastStopReason,
  lastModelRole,
  hasUnresolvedCalls,
  hasAbortedTool,
  endedOnTool,
}: TurnOutcomeInput): TurnOutcome => {
  if (last && running) return 'running';

  if ((last && runFailureReason === 'aborted') || lastStopReason === 'aborted' || hasAbortedTool) {
    return 'stopped';
  }

  if (
    (last && runFailureReason !== undefined && runFailureReason !== 'aborted') ||
    lastStopReason === 'error' ||
    hasUnresolvedCalls
  ) {
    return 'failed';
  }

  if (lastModelRole === 'toolResult' && !endedOnTool) return 'failed';

  return 'done';
};

const displayStatusOf = (status: PlanStepStatus, outcome: TurnOutcome): DisplayStepStatus => {
  if (status !== 'in_progress' || outcome === 'running') return status;

  if (outcome === 'stopped') return 'stopped';

  if (outcome === 'failed') return 'interrupted';

  return 'incomplete';
};

const planStateOf = (
  outcome: TurnOutcome,
  counts: { done: number; failed: number; skipped: number; pending: number; incomplete: number },
  total: number,
): { state: PlanStateKind; defaultOpen: boolean } => {
  if (outcome === 'running') return { state: 'running', defaultOpen: true };

  if (outcome === 'stopped') return { state: 'stopped', defaultOpen: true };

  if (outcome === 'failed') {
    return { state: counts.failed > 0 ? 'failed' : 'interrupted', defaultOpen: true };
  }

  if (counts.failed > 0) return { state: 'failed', defaultOpen: true };

  if (counts.incomplete > 0) return { state: 'incomplete', defaultOpen: true };

  if (counts.pending > 0) return { state: 'paused', defaultOpen: true };

  if (counts.done === 0 && counts.skipped === total) {
    return { state: 'skipped', defaultOpen: false };
  }

  return { state: 'completed', defaultOpen: false };
};

/** Reconciles the agent's latest plan with the turn's actual outcome so UI never spins or lies. */
export const resolvePlanView = (plan: TurnPlan, outcome: TurnOutcome): ResolvedPlan => {
  const seen = new Map<string, number>();

  const steps: ResolvedPlanStep[] = plan.steps.map((step) => {
    const count = (seen.get(step.title) ?? 0) + 1;

    seen.set(step.title, count);

    return {
      key: count === 1 ? step.title : `${step.title}#${count}`,
      title: step.title,
      status: displayStatusOf(step.status, outcome),
      ...(step.note ? { note: step.note } : {}),
    };
  });

  const counts = { done: 0, failed: 0, skipped: 0, pending: 0, incomplete: 0 };

  for (const step of steps) {
    if (step.status === 'done') counts.done += 1;
    else if (step.status === 'failed') counts.failed += 1;
    else if (step.status === 'skipped') counts.skipped += 1;
    else if (step.status === 'pending') counts.pending += 1;
    else if (step.status === 'incomplete') counts.incomplete += 1;
  }

  const activeStep =
    outcome === 'running'
      ? (steps.find((step) => step.status === 'in_progress')?.title ?? null)
      : null;

  const { state, defaultOpen } = planStateOf(outcome, counts, steps.length);

  return {
    ...(plan.title ? { title: plan.title } : {}),
    state,
    steps,
    doneCount: counts.done,
    failedCount: counts.failed,
    skippedCount: counts.skipped,
    total: steps.length,
    activeStep,
    defaultOpen,
  };
};
