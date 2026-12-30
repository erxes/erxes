import { AutomationDefinition } from '@erxes/core-contract';
import { automations, type Db } from '@erxes/core-db';
import { AI_WORKFLOW_TRIGGERS, SCHEDULE_TASK_ACTIONS } from '@erxes/core-db/assistantEnums';
import { CONTENT_TYPES, SCHEDULE_INTERVALS } from '@erxes/core-db/enums';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { fail, inputIssues, notFound } from '~/http/errors';
import { localDateTime, orgTimezone } from '~/lib/orgTime';
import { employeeLink } from '~/modules/agents/links';
import {
  activateAutomation,
  createAutomation,
  getAutomation,
  pauseAutomation,
  removeAutomation,
  updateAutomation,
} from '~/modules/automations/automations.service';
import { checkDefinition } from '~/modules/automations/definitions';
import { startAutomation } from '~/modules/automations/runs.service';
import { type Employee, faceOf, findEmployee } from './aiTeam';

/**
 * A trigger as a model writes it: flat, with every key that is left out optional. The
 * automation's own schema checks it after `tidied`, and says what is wrong.
 */
const Trigger = z.looseObject({
  kind: z.enum(AI_WORKFLOW_TRIGGERS),
  every: z.enum(SCHEDULE_INTERVALS).optional().describe('schedule: the unit it repeats in'),
  interval: z
    .int()
    .optional()
    .describe('schedule: every N minutes (5 to 59) or hours (1 to 23); leave it out otherwise'),
  at: z
    .string()
    .optional()
    .describe(
      'schedule, date: HH:MM on a 24-hour clock in the organisation’s time zone; 09:00 when left out. For every "hour", its minutes count',
    ),
  weekdays: z
    .array(z.int().min(1).max(7))
    .optional()
    .describe('schedule every "week": the days, 1 = Monday … 7 = Sunday'),
  dayOfMonth: z.int().min(1).max(31).optional().describe('schedule every "month": the day'),
  event: z
    .string()
    .optional()
    .describe('event: a trigger type from callApi automations.catalog, "core.customer.created"'),
  conditions: z
    .record(z.string(), z.unknown())
    .optional()
    .describe('event, app, date: { match: "all" | "any", rules: [{ path, op, value }] }'),
  app: z.string().optional().describe('app: the app’s key, such as "github"'),
  trigger: z.string().optional().describe('app: the app trigger’s key, such as "issue_opened"'),
  connectionId: z.string().optional().describe('app: the app’s connection from the catalog'),
  params: z.record(z.string(), z.unknown()).optional().describe('app: the trigger’s params'),
  subject: z.enum(CONTENT_TYPES).optional().describe('date: whose date it is'),
  field: z.string().optional().describe('date: "birthDate" or "data.<key>" of a date field'),
  offsetDays: z.int().optional().describe('date: days after (or, negative, before) the date'),
  yearly: z.boolean().optional().describe('date: every year on the day'),
});

export const TaskInput = z.object({
  action: z
    .enum(SCHEDULE_TASK_ACTIONS)
    .describe(
      'create makes a workflow and turns it on; update changes what you give and leaves it on or off; pause, resume, remove and run_now act on workflowId',
    ),
  workflowId: z
    .string()
    .max(64)
    .optional()
    .describe('For every action but create. Without it, the answer lists the workflows'),
  name: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .optional()
    .describe('create: a short name, such as "Monday lead report"'),
  goal: z
    .string()
    .trim()
    .min(1)
    .max(4000)
    .optional()
    .describe(
      'create: what to do in each run and where to deliver it, complete in itself: nobody is there to answer a question',
    ),
  trigger: Trigger.optional().describe(
    'create: when it runs. Every weekday at 9: { kind: "schedule", every: "week", weekdays: [1,2,3,4,5], at: "09:00" }. Every 15 minutes: { kind: "schedule", every: "minute", interval: 15 }. Every 2 hours: { kind: "schedule", every: "hour", interval: 2 }. The 1st of the month: { kind: "schedule", every: "month", dayOfMonth: 1, at: "09:00" }. New customer: { kind: "event", event: "core.customer.created" }',
  ),
  activate: z
    .boolean()
    .optional()
    .describe(
      'create: false saves it turned off; leave it out to turn it on. update: true turns it on',
    ),
  runNow: z
    .boolean()
    .optional()
    .describe('create, update, resume: true also runs it once right away'),
});

export type Task = z.infer<typeof TaskInput>;

const missing = (field: string, message: string) =>
  fail('INVALID_INPUT', message, { issues: [{ path: [field], message }] });

/** What a model writes by habit and means plainly: every 1 day is a day; days of a week, weekly. */
const tidied = ({ interval, every, ...trigger }: z.infer<typeof Trigger>) => ({
  ...trigger,
  every: every === 'day' && trigger.weekdays?.length ? 'week' : every,
  interval: interval === 1 && every !== 'hour' && every !== 'minute' ? undefined : interval,
});

const definitionFrom = (definition: unknown) => {
  const { data, error } = AutomationDefinition.safeParse(definition);

  if (error) throw fail('INVALID_INPUT', z.prettifyError(error), inputIssues(error));

  return data;
};

/** The AI workflows of one AI employee. */
export const workflowsOf = (employeeUserId: string) =>
  and(
    eq(automations.kind, 'ai'),
    sql`${automations.definition}->'steps'->0->>'agentId' = ${employeeUserId}`,
  );

type Workflow = Awaited<ReturnType<typeof getAutomation>>;

/** The one step of an AI workflow. */
export const aiStepOf = ({ definition }: Pick<Workflow, 'definition'>) => {
  const [step] = definition.steps;

  return step?.type === 'ai' ? step : undefined;
};

const create = async (tx: Db, task: Task, employee: Employee) => {
  if (!task.name) throw missing('name', 'Name the workflow');

  if (!task.goal) throw missing('goal', 'Say what to do in each run');

  if (!task.trigger) throw missing('trigger', 'Say when it runs');

  const definition = definitionFrom({
    trigger: tidied(task.trigger),
    steps: [{ id: 'ai', type: 'ai', agentId: employee.userId, goal: task.goal }],
    reentry: 'always',
  });

  const off = task.activate === false && !task.runNow;

  if (off) await checkDefinition(tx, definition);

  const saved = await createAutomation(tx, { name: task.name, definition });

  return off ? saved : activateAutomation(tx, saved.id);
};

const update = async (tx: Db, task: Task, workflow: Workflow, employee?: Employee) => {
  const step = aiStepOf(workflow);

  const definition =
    task.trigger || task.goal || employee
      ? definitionFrom({
          ...workflow.definition,
          ...(task.trigger ? { trigger: tidied(task.trigger) } : {}),
          steps: [
            { ...step, goal: task.goal ?? step?.goal, agentId: employee?.userId ?? step?.agentId },
          ],
        })
      : undefined;

  if (definition) await checkDefinition(tx, definition);

  const saved = await updateAutomation(tx, workflow.id, { name: task.name, definition });

  return task.activate && saved.status !== 'active' ? activateAutomation(tx, saved.id) : saved;
};

const workflowOrThrow = async (tx: Db, { workflowId }: Task, only: string | undefined) => {
  if (!workflowId) {
    const rows = await tx
      .select({ id: automations.id, name: automations.name, status: automations.status })
      .from(automations)
      .where(only ? workflowsOf(only) : eq(automations.kind, 'ai'))
      .orderBy(desc(automations.updatedAt))
      .limit(50);

    const list = rows.map((row) => `${row.id} "${row.name}" (${row.status})`).join(', ');

    throw missing(
      'workflowId',
      `Say which workflow with workflowId: ${list || 'there is none yet'}`,
    );
  }

  const workflow = await getAutomation(tx, workflowId);
  const step = aiStepOf(workflow);

  if (!step || (only && step.agentId !== only)) throw notFound('AI workflow');

  return workflow;
};

/** Does one action to a workflow; `startNow` also runs it once. */
const done = async (tx: Db, task: Task, workflow: Workflow, employee?: Employee) => {
  switch (task.action) {
    case 'create':
      return workflow;
    case 'update':
      return update(tx, task, workflow, employee);
    case 'pause':
      return pauseAutomation(tx, workflow.id);
    case 'resume':
      return activateAutomation(tx, workflow.id);
    case 'remove':
      await removeAutomation(tx, workflow.id);

      return { ...workflow, status: null, nextRunAt: null };
    case 'run_now':
      return workflow.status === 'active' ? workflow : activateAutomation(tx, workflow.id);
  }
};

interface Worker {
  /** Who does the work of a new workflow, or takes over an existing one when it names them. */
  employee: (tx: Db) => Promise<Employee & { created: boolean }>;
  /** update: the workflow moves to `employee`. */
  moves?: boolean;
  /** The only AI employee whose workflows may change (its team member id); none: anyone's. */
  only?: string;
}

/** Makes, changes or runs an AI employee's workflow as the member, in their transaction. */
export const runTask = async (tx: Db, task: Task, { employee, moves = false, only }: Worker) => {
  const given =
    task.action === 'create' || (task.action === 'update' && moves)
      ? await employee(tx)
      : undefined;

  const before =
    task.action === 'create' && given
      ? await create(tx, task, given)
      : await workflowOrThrow(tx, task, only);

  const runs =
    task.action === 'run_now' ||
    (task.runNow === true && task.action !== 'pause' && task.action !== 'remove');

  const after = await done(tx, task, before, given);
  const ready = runs && after.status !== 'active' ? await activateAutomation(tx, after.id) : after;
  const { id, name, status, nextRunAt, definition } = ready;
  const started = runs ? await startAutomation(tx, id) : undefined;
  const agentId = given?.userId ?? aiStepOf(before)?.agentId;
  const worker = given ?? (agentId ? await findEmployee(tx, agentId) : undefined);

  const timeZone = await orgTimezone(tx);

  return {
    ok: true as const,
    action: task.action,
    workflow: {
      id,
      name,
      status: status ?? ('removed' as const),
      trigger: definition.trigger,
      nextRunAt,
      nextRunLocal: nextRunAt ? localDateTime(timeZone, nextRunAt) : null,
      /** Both `trigger.at` and `nextRunLocal` use this organisation clock. */
      timeZone,
    },
    ...(started ? { started } : {}),
    employee: worker ? { ...faceOf(worker), created: given?.created ?? false } : null,
    link: worker
      ? employeeLink(worker.id, { tab: 'workflows' })
      : `/automations/${encodeURIComponent(id)}`,
  };
};
