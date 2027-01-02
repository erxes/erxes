import {
  AI_GOAL_MAX,
  CONDITION_MATCHES,
  CONDITION_OPERATORS,
  CONTENT_TYPES,
  DECISION_PROVIDERS,
  DELAY_UNITS,
  HOOK_COMPANY_KEYS,
  HOOK_CUSTOMER_KEYS,
  REENTRY_RULES,
  RELATIVE_DATE_UNITS,
  SCHEDULE_INTERVALS,
} from './enums';
import type {
  ConditionGroup as StoredConditionGroup,
  ConditionRule as StoredConditionRule,
} from './schema/common';
import { z } from 'zod';

// ─── Definition ─────────────────────────────────────────────────────────────

const KEY = String.raw`[^.{}|\s](?:[^.{}|]{0,58}[^.{}|\s])?`;

export const DATA_KEY = new RegExp(`^${KEY}$`);

export const dataPath = (deeper: number) => new RegExp(`^${KEY}(\\.${KEY}){0,${deeper}}$`);

/** Where a condition or template reads from: `event.payload.amount`, `subject.primaryEmail`, `steps.s2.output.id`. */
export const ContextPath = z
  .string()
  .trim()
  .regex(new RegExp(`^(event|subject|steps|run)(\\.${KEY})*$`), 'a path like subject.primaryEmail');

export { CONDITION_OPERATORS };

export const ConditionOperator = z.enum(CONDITION_OPERATORS);

/** The value of a relative-date rule: "within the last 30 days". */
export const RelativeAmount = z.object({
  amount: z.int().min(0).max(3650),
  unit: z.enum(RELATIVE_DATE_UNITS).default('days'),
});

export type RelativeAmount = z.infer<typeof RelativeAmount>;

export type ConditionRule = StoredConditionRule;

export const ConditionRule: z.ZodType<ConditionRule> = z.lazy(() =>
  z.object({
    path: ContextPath,
    op: ConditionOperator,
    value: z.unknown().optional(),
    /** On a list filter's relation rule: only the related rows that match. */
    where: ConditionGroup.optional(),
  }),
);

export type ConditionGroup = StoredConditionGroup;

/** Rules (or nested groups) that must all, or any, hold. */
export const ConditionGroup: z.ZodType<ConditionGroup> = z.lazy(() =>
  z.object({
    match: z.enum(CONDITION_MATCHES),
    rules: z.array(z.union([ConditionRule, ConditionGroup])).max(50),
  }),
);

const StepId = z.string().regex(/^[a-z0-9]{1,24}$/i, 'letters and digits');
const Label = z.string().trim().max(100).optional();

const Duration = {
  amount: z.int().min(1).max(10_000),
  unit: z.enum(DELAY_UNITS),
};

/**
 * Action input: values, or text with `{{subject.firstName}}`-style
 * placeholders (with filters: `{{subject.firstName | default: "there"}}`)
 * filled from the run's context when the step runs.
 */
export const ActionInput = z
  .record(z.string().max(60), z.unknown())
  .refine((value) => JSON.stringify(value).length <= 250_000, 'at most 250 KB');

export type AutomationStep =
  | { id: string; type: 'action'; action: string; input: Record<string, unknown>; label?: string }
  | {
      id: string;
      type: 'delay';
      amount?: number;
      unit?: (typeof DELAY_UNITS)[number];
      until?: string;
      label?: string;
    }
  | {
      id: string;
      type: 'wait_for';
      /** The event to wait for, about the same customer or company. */
      event: string;
      conditions?: ConditionGroup;
      /** Give up after this long (the step's output says `matched: false`). */
      amount: number;
      unit: (typeof DELAY_UNITS)[number];
      label?: string;
    }
  | {
      id: string;
      type: 'branch';
      conditions: ConditionGroup;
      then: AutomationStep[];
      else: AutomationStep[];
      label?: string;
    }
  | {
      id: string;
      type: 'switch';
      /** The first case whose conditions hold runs; otherwise `otherwise`. */
      cases: { label?: string; conditions: ConditionGroup; steps: AutomationStep[] }[];
      otherwise: AutomationStep[];
      label?: string;
    }
  | {
      id: string;
      type: 'split';
      /** A/B: each run takes one path at random, by weight (a run always gets the same path). */
      paths: { label?: string; weight: number; steps: AutomationStep[] }[];
      label?: string;
    }
  | {
      id: string;
      type: 'decide';
      provider: (typeof DECISION_PROVIDERS)[number];
      connection?: string;
      model?: string;
      question: string;
      state: string;
      minConfidence?: number;
      paths: { label: string; meaning?: string; steps: AutomationStep[] }[];
      otherwise: AutomationStep[];
      label?: string;
    }
  | { id: string; type: 'stop'; label?: string }
  | { id: string; type: 'ai'; agentId: string; goal: string; label?: string };

const decideStep = (step: z.ZodType<AutomationStep>) =>
  z.object({
    id: StepId,
    type: z.literal('decide'),
    provider: z.enum(DECISION_PROVIDERS),
    connection: z.string().max(64).optional(),
    model: z.string().trim().max(100).optional(),
    question: z.string().trim().max(2000),
    state: z.string().max(20_000),
    minConfidence: z.number().min(0).max(1).optional(),
    paths: z
      .array(
        z.object({
          label: z.string().trim().min(1, 'Name the path').max(60),
          meaning: z.string().trim().max(500).optional(),
          steps: z.array(step).max(100),
        }),
      )
      .min(2)
      .max(10)
      .refine(
        (paths) =>
          new Set(['otherwise', ...paths.map((path) => path.label.toLowerCase())]).size ===
          paths.length + 1,
        'Give each path its own name, other than “otherwise”',
      ),
    otherwise: z.array(step).max(100),
    label: Label,
  });

export const AutomationStep: z.ZodType<AutomationStep> = z.lazy(
  () =>
    z.discriminatedUnion('type', [
      z.object({
        id: StepId,
        type: z.literal('action'),
        action: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/),
        input: ActionInput,
        label: Label,
      }),
      z.object({
        id: StepId,
        type: z.literal('delay'),
        amount: z.int().min(1).max(10_000).optional(),
        unit: z.enum(DELAY_UNITS).optional(),
        /** A date to wait until (template allowed), instead of an amount. */
        until: z.string().max(200).optional(),
        label: Label,
      }),
      z.object({
        id: StepId,
        type: z.literal('wait_for'),
        event: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/),
        conditions: ConditionGroup.optional(),
        ...Duration,
        label: Label,
      }),
      z.object({
        id: StepId,
        type: z.literal('branch'),
        conditions: ConditionGroup,
        then: z.array(AutomationStep).max(100),
        else: z.array(AutomationStep).max(100),
        label: Label,
      }),
      z.object({
        id: StepId,
        type: z.literal('switch'),
        cases: z
          .array(
            z.object({
              label: Label,
              conditions: ConditionGroup,
              steps: z.array(AutomationStep).max(100),
            }),
          )
          .min(1)
          .max(10),
        otherwise: z.array(AutomationStep).max(100),
        label: Label,
      }),
      z.object({
        id: StepId,
        type: z.literal('split'),
        paths: z
          .array(
            z.object({
              label: Label,
              weight: z.int().min(1).max(100),
              steps: z.array(AutomationStep).max(100),
            }),
          )
          .min(2)
          .max(5),
        label: Label,
      }),
      decideStep(AutomationStep),
      z.object({ id: StepId, type: z.literal('stop'), label: Label }),
    ]) as z.ZodType<AutomationStep>,
);

/** `HH:MM`, 24-hour. */
const TimeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM');

/** Which records a scheduled or manual run goes through: none (one run), or each matching customer/company. */
export const Audience = z.object({
  type: z.enum(CONTENT_TYPES),
  /** Conditions on `subject.*`; empty: every record. */
  conditions: ConditionGroup.optional(),
});

export type Audience = z.infer<typeof Audience>;

export const HookField = z
  .string()
  .max(200)
  .regex(new RegExp(`^(body|query)(\\.${KEY}){1,4}$`), 'body.<key> or query.<key>');

const AppField = z.string().max(200).regex(dataPath(4), '<key> of the event');

const subjectFrom = (field: z.ZodString) =>
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('customer'), by: z.enum(HOOK_CUSTOMER_KEYS), field }),
    z.object({ type: z.literal('company'), by: z.enum(HOOK_COMPANY_KEYS), field }),
  ]);

export const HookSubject = subjectFrom(HookField);

export const AppSubject = subjectFrom(AppField);

export type HookSubject = z.infer<typeof HookSubject>;

/** When a scheduled automation runs: every N minutes or hours, or daily, weekly or monthly. */
export const AutomationSchedule = z.object({
  every: z.enum(SCHEDULE_INTERVALS),
  interval: z.int().min(1).max(59).optional(),
  at: TimeOfDay.default('09:00'),
  /** 1 = Monday … 7 = Sunday (week). */
  weekdays: z.array(z.int().min(1).max(7)).max(7).optional(),
  dayOfMonth: z.int().min(1).max(31).optional(),
});

export type AutomationSchedule = z.infer<typeof AutomationSchedule>;

export const AutomationTrigger = z.discriminatedUnion('kind', [
  /** When an event happens (`core.customer.created`, `hr.leave.approved`). */
  z.object({
    kind: z.literal('event'),
    event: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/),
    conditions: ConditionGroup.optional(),
  }),
  /** On a schedule: every N minutes or hours, or every day, week (on weekdays) or month (on a day), at a time in the organisation's time zone. */
  AutomationSchedule.extend({
    kind: z.literal('schedule'),
    audience: Audience.optional(),
  }),
  /** Around a date on each record: "3 days before contract end", "on the birthday" (every year). */
  z.object({
    kind: z.literal('date'),
    subject: z.enum(CONTENT_TYPES),
    /** A customer's `birthDate`, or a Data Extensions date field, `data.<key>`. */
    field: z.string().min(1).max(64),
    /** Days after (positive) or before (negative) the date. */
    offsetDays: z.int().min(-365).max(365).default(0),
    /** Every year on the day (birthdays, anniversaries). */
    yearly: z.boolean().default(false),
    /** In the organisation's time zone, as is the day. */
    at: TimeOfDay.default('09:00'),
    conditions: ConditionGroup.optional(),
  }),
  /** Started by a member: on chosen records, or on every record that matches. */
  z.object({ kind: z.literal('manual'), audience: Audience.optional() }),
  z.object({
    kind: z.literal('webhook'),
    subject: HookSubject.optional(),
    conditions: ConditionGroup.optional(),
  }),
  z.object({
    kind: z.literal('app'),
    app: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'Choose an app event'),
    trigger: z.string().regex(/^[a-z][a-z0-9_]{0,59}$/, 'Choose an app event'),
    connectionId: z.string().min(1, 'Choose a connection').max(64),
    params: z.record(z.string(), z.json()).default({}),
    subject: AppSubject.optional(),
    conditions: ConditionGroup.optional(),
  }),
]);

export type AutomationTrigger = z.infer<typeof AutomationTrigger>;

/**
 * When the same customer or company may run through again:
 * every time, only once ever, or once a day.
 */
export const Reentry = z.enum(REENTRY_RULES);

const AiStep = z.object({
  id: StepId,
  type: z.literal('ai'),
  agentId: z.string().max(64),
  goal: z.string().trim().max(AI_GOAL_MAX),
  label: Label,
});

export const AutomationDefinition = z.object({
  trigger: AutomationTrigger,
  steps: z
    .array(z.union([AiStep, AutomationStep]))
    .min(1)
    .max(100)
    .refine(
      (steps) => steps.length === 1 || steps.every((step) => step.type !== 'ai'),
      'An AI employee step runs alone',
    ),
  reentry: Reentry.default('always'),
  /** Once these hold, the record leaves the automation (checked before each step and while waiting). */
  goal: ConditionGroup.optional(),
  /** At most this many runs start an hour (beyond it, events are skipped and counted). */
  maxRunsPerHour: z.int().min(1).max(100_000).optional(),
});

export type AutomationDefinition = z.infer<typeof AutomationDefinition>;
