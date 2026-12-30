import type { AutomationDefinition, AutomationStep, DryRunStep } from '@erxes/core-contract';
import { type ContentType, type Db, savepoint } from '@erxes/core-db';
import { DECISION_INTEGRATIONS } from '@erxes/integrations/server';
import { callerCan } from '~/http/access';
import { invalidInput, notAllowed, notFound } from '~/http/errors';
import { findAutomation } from './automations.service';
import { type ConditionChecker, conditionChecker, type SubjectRef } from './conditionCheck';
import { type Cursor, enterArm, nextCursor, splitPath, stepAt } from './cursor';
import { definitionProblems } from './definitions';
import { renderActionInput } from './stepInput';
import { automationCatalog } from './automationCatalog';
import { HookRequest, hookEvent } from './hooks';
import { findHookSubject, noHookSubject } from './hookSubject';
import { armConditions } from './steps';
import { subjectOf } from './subjects';
import { render } from './templates';
import { loadTestEvent, triggerEventType } from './testEvents';
import { triggerConditions } from './conditions';

/** The most steps a dry run follows (a loop guard). */
const MAX_DRY_STEPS = 200;

interface DryRun {
  client: Db;
  definition: AutomationDefinition;
  actions: Awaited<ReturnType<typeof automationCatalog>>['actions'];
  context: Record<string, unknown>;
  hasSubject: boolean;
  /** Seeds the split's choice, so the same record takes the same path. */
  seed: string;
  assumeEventHappens: boolean;
}

/** What one step would do. */
interface Probe {
  outcome: string;
  next: Cursor | null;
  input?: unknown;
  html?: string | null;
  problem?: string | null;
  output?: unknown;
}

const labelled = (index: number, label: string | null | undefined) =>
  `${index + 1}${label ? ` (${label})` : ''}`;

const probeAction = async (step: Extract<AutomationStep, { type: 'action' }>, dry: DryRun) => {
  const action = dry.actions.find((item) => item.type === step.action);
  let input: unknown = null;
  let html: string | null = null;
  let problem: string | null = null;

  try {
    ({ input, html } = await savepoint((tx) => renderActionInput(tx, step, dry.context)));
  } catch (error) {
    problem = error instanceof Error ? error.message : String(error);
  }

  if (!action) problem = `Unknown action ${step.action}`;
  else if (action.subject && !dry.hasSubject)
    problem = 'Needs a customer or company: pick one to test with';

  return { outcome: `Would run “${action?.label ?? step.action}”`, input, html, problem };
};

const probeWait = (step: AutomationStep, dry: DryRun) => {
  if (step.type === 'delay')
    return step.until
      ? `Would wait until ${String(render(step.until, dry.context))}`
      : `Would wait ${step.amount} ${step.unit}`;

  if (step.type !== 'wait_for') return null;

  return dry.assumeEventHappens
    ? `Would wait for ${step.event} (up to ${step.amount} ${step.unit}); assumed it happens`
    : `Would wait for ${step.event} up to ${step.amount} ${step.unit}; assumed it doesn't`;
};

/** Which arm a branch, switch or split takes (`arms`: whether each of its conditions holds), or null for other steps. */
const probeArm = (
  step: AutomationStep,
  cursor: Cursor,
  dry: DryRun,
  arms: boolean[],
): Probe | null => {
  const { steps } = dry.definition;

  if (step.type === 'branch') {
    const matched = arms[0] === true;

    return {
      outcome: matched
        ? 'Conditions hold: “if it matches” path'
        : 'Conditions don’t hold: “otherwise” path',
      output: { matched },
      next: enterArm(steps, cursor, matched ? 'then' : 'else'),
    };
  }

  if (step.type === 'switch') {
    const chosen = arms.findIndex(Boolean);
    const match = step.cases[chosen];

    return {
      outcome: match ? `Case ${labelled(chosen, match.label)}` : 'Otherwise',
      output: { case: match ? chosen : 'otherwise' },
      next: enterArm(steps, cursor, match ? `case:${chosen}` : 'otherwise'),
    };
  }

  if (step.type === 'decide') {
    const asked = DECISION_INTEGRATIONS[step.provider].name;

    return {
      outcome: `Would ask ${asked} to pick a path; assumed path ${labelled(0, step.paths[0]?.label)}`,
      input: render({ question: step.question, state: step.state }, dry.context),
      output: { path: step.paths[0]?.label ?? null },
      next: enterArm(steps, cursor, 'path:0'),
    };
  }

  if (step.type === 'split') {
    const path = splitPath(dry.seed, step);

    return {
      outcome: `Path ${labelled(path, step.paths[path]?.label)} (chosen at random by weight)`,
      output: { path },
      next: enterArm(steps, cursor, `path:${path}`),
    };
  }

  return null;
};

const probeStep = async (
  step: AutomationStep,
  cursor: Cursor,
  dry: DryRun,
  arms: boolean[],
): Promise<Probe> => {
  const next = nextCursor(dry.definition.steps, cursor);

  if (step.type === 'action') return { ...(await probeAction(step, dry)), next };

  if (step.type === 'ai')
    return {
      outcome: step.goal.trim()
        ? 'Would hand the goal to the AI employee'
        : 'Would run the AI employee',
      input: render({ agentId: step.agentId, goal: step.goal }, dry.context),
      output: { answer: null, link: null, threadId: null },
      next,
    };

  const wait = probeWait(step, dry);

  if (wait !== null)
    return {
      outcome: wait,
      next,
      output: step.type === 'wait_for' ? { matched: dry.assumeEventHappens } : null,
    };

  return probeArm(step, cursor, dry, arms) ?? { outcome: 'Stops here', next: null };
};

/**
 * Follows the steps from the first, recording what each would do. Before each step the goal and
 * the step's conditions are checked as a run checks them.
 */
const trace = async (dry: DryRun, checker: ConditionChecker, subject: SubjectRef | null) => {
  const { definition } = dry;
  const lines: DryRunStep[] = [];
  const outputs: Record<string, { output: unknown }> = {};

  const follow = async (cursor: Cursor | null, count: number): Promise<void> => {
    const step = cursor && count < MAX_DRY_STEPS ? stepAt(definition.steps, cursor) : null;

    if (!cursor || !step) return;

    const [goalMet, ...arms] = await checker.check(subject, [
      { group: definition.goal, context: dry.context },
      ...armConditions(step).map((group) => ({ group, context: dry.context })),
    ]);

    if (definition.goal && goalMet) {
      lines.push({
        stepId: step.id,
        type: 'goal',
        outcome: 'The goal is met: the record leaves here',
        input: null,
        html: null,
        problem: null,
      });

      return;
    }

    const probe = await probeStep(step, cursor, dry, arms);

    outputs[step.id] = { output: probe.output ?? null };
    dry.context = { ...dry.context, steps: { ...outputs } };
    lines.push({
      stepId: step.id,
      type: step.type === 'action' ? step.action : step.type,
      outcome: probe.outcome,
      input: probe.input ?? null,
      html: probe.html ?? null,
      problem: probe.problem ?? null,
    });

    await follow(probe.next, count + 1);
  };

  await follow([0], 0);

  return lines;
};

interface TestInput {
  definition?: AutomationDefinition;
  subjectType?: ContentType;
  subjectId?: string;
  eventId?: string;
  payload?: Record<string, unknown>;
  assumeEventHappens: boolean;
}

const testEvent = async (
  client: Db,
  trigger: AutomationDefinition['trigger'],
  input: TestInput,
) => {
  if (input.eventId) {
    const row = await loadTestEvent(client, trigger, input.eventId);

    return {
      event: {
        id: row.id,
        type: row.type,
        occurredAt: row.occurredAt.toISOString(),
        actorType: row.actorType,
        actorId: row.actorId,
        entityType: row.entityType,
        entityId: row.entityId,
        summary: row.summary,
        payload: input.payload ?? row.payload,
      },
      defaultSubject: { subjectType: row.subjectType, subjectId: row.subjectId },
    };
  }

  const occurredAt = new Date().toISOString();

  if (trigger.kind !== 'webhook')
    return {
      event: {
        type: triggerEventType(trigger) ?? trigger.kind,
        occurredAt,
        payload: input.payload ?? {},
      },
      defaultSubject: { subjectType: null, subjectId: null },
    };

  const request = HookRequest.safeParse(input.payload ?? {});

  if (!request.success) throw invalidInput(request.error);

  return {
    event: hookEvent(request.data),
    defaultSubject: { subjectType: null, subjectId: null },
  };
};

const testSubject = async (
  client: Db,
  trigger: AutomationDefinition['trigger'],
  input: TestInput,
  event: Record<string, unknown>,
  defaultSubject: { subjectType: ContentType | null; subjectId: string | null },
) => {
  const { subjectType = null, subjectId = null } = input;

  if (!subjectId) {
    if (defaultSubject.subjectType && defaultSubject.subjectId) {
      return subjectOf(client, defaultSubject.subjectType, defaultSubject.subjectId);
    }

    if ((trigger.kind !== 'webhook' && trigger.kind !== 'app') || !trigger.subject) return null;

    const found = await findHookSubject(client, trigger.subject, { event });

    if (!found) throw noHookSubject();

    return found;
  }

  const subject = await subjectOf(client, subjectType, subjectId);

  if (!subject) throw notFound(subjectType === 'customer' ? 'Customer' : 'Company');

  return subject;
};

/**
 * A dry run of the working copy for one record: which way each branch goes,
 * what each action would get (placeholders filled), where it would wait.
 * Nothing is changed.
 */
export const testAutomation = async (client: Db, id: string, input: TestInput) => {
  if (input.definition !== undefined && !callerCan('automations.manage')) {
    throw notAllowed('automations.manage');
  }

  const row = await findAutomation(client, id);
  const definition = input.definition ?? row.definition;
  const { trigger } = definition;

  const { event, defaultSubject } = await testEvent(client, trigger, input);
  const subject = await testSubject(client, trigger, input, event, defaultSubject);
  const subjectType = subject?.type ?? null;
  const subjectId = subject?.id ?? null;

  // Shaped like a delivered event, so conditions on `event.subjectId` read the same as in a run.
  const context = { event: { ...event, subjectType, subjectId }, subject, steps: {} };

  const dry: DryRun = {
    client,
    definition,
    actions: (await automationCatalog(client)).actions,
    context,
    hasSubject: subject !== null,
    seed: `test:${subjectId ?? 'none'}`,
    assumeEventHappens: input.assumeEventHappens,
  };

  // As the member testing: their "me", the relations they may see.
  const checker = conditionChecker(client);
  const ref = subject ? { type: subject.type, id: subject.id } : null;

  const [triggerMatches = false, goalMet = false] = await checker.check(ref, [
    { group: triggerConditions(trigger), context },
    { group: definition.goal, context },
  ]);

  return {
    triggerMatches,
    goalMetAtStart: Boolean(definition.goal && goalMet),
    problems: await definitionProblems(client, definition),
    trace: await trace(dry, checker, ref),
  };
};
