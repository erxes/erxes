import {
  AGENT_ACTIONS,
  AGENT_APPROVAL_DECISIONS,
  AGENT_APPROVAL_STATUSES,
} from '@erxes/core-db/assistantEnums';
import { agentApprovals } from '@erxes/core-db/schema';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate } from './common';
import { Currency } from './money';

/** What an agent does with a call that changes something: makes it, asks a person, or neither. */
export const PluginAgentAction = z.enum(AGENT_ACTIONS);

export type PluginAgentAction = z.infer<typeof PluginAgentAction>;

/**
 * The owner's rule for one procedure (`shop:portal:checkout`). With `allow`, a limit
 * (`limitAmount`, in the smallest unit of `limitCurrency`) is the most the agent may do itself
 * for one customer in 24 hours, this call included; above it, it asks. The amount is the one in
 * the call, where the route marks it (`x-erxes-amount`): a call without one, or in another
 * currency, asks.
 */
export const PluginAgentRule = z
  .object({
    procedure: z.string().min(3).max(200),
    action: PluginAgentAction,
    limitAmount: z.int().min(0).nullable().default(null),
    limitCurrency: Currency.nullable().default(null),
  })
  .refine((rule) => (rule.limitAmount === null) === (rule.limitCurrency === null), {
    message: 'a limit has an amount and a currency',
    path: ['limitCurrency'],
  });

export type PluginAgentRule = z.infer<typeof PluginAgentRule>;

/**
 * What an agent may change. Core asks the plugin's setup route for these again before every call
 * that changes something, so what the plugin answers for the conversation now counts.
 * `otherwise` goes for a procedure without a rule. `test`: nothing is called or kept, and the
 * agent hears what would have happened.
 */
export const PluginAgentActions = z.object({
  test: z.boolean().default(false),
  otherwise: PluginAgentAction.default('ask'),
  rules: z
    .array(PluginAgentRule)
    .max(200)
    .refine(
      (rules) => new Set(rules.map(({ procedure }) => procedure)).size === rules.length,
      'one rule per procedure',
    )
    .default([]),
});

export type PluginAgentActions = z.infer<typeof PluginAgentActions>;

/** Something an agent on a portal can change, for the page that sets its rules. */
export const PluginAgentActionInfo = z.object({
  procedure: z.string(),
  plugin: z.string(),
  pluginTitle: z.string(),
  summary: z.string(),
  description: z.string(),
  /** Whether its call carries its amount and currency, so a rule can have a limit. */
  hasAmount: z.boolean(),
  /** Only for a customer who signed in. */
  signedIn: z.boolean(),
});

/**
 * A call that waits for a person, or waited. `status`: `waiting`; `running` while core makes it;
 * `done`; `failed` (the route refused it); `unknown` (no clear answer came, so a person checks:
 * core never makes it again); `declined`; `expired`; `cancelled` (the rules, the customer or
 * the conversation changed before the yes).
 */
export const PluginAgentApproval = createSelectSchema(agentApprovals, {
  input: () => z.record(z.string(), z.unknown()),
  status: () => z.enum(AGENT_APPROVAL_STATUSES),
  amount: () => z.int(),
  decidedAt: isoDate,
  expiresAt: isoDate,
  createdAt: isoDate,
}).pick({
  id: true,
  agentKey: true,
  instance: true,
  conversation: true,
  procedure: true,
  summary: true,
  input: true,
  amount: true,
  currency: true,
  customerId: true,
  status: true,
  reason: true,
  decidedBy: true,
  decidedAt: true,
  expiresAt: true,
  createdAt: true,
});

export type PluginAgentApproval = z.infer<typeof PluginAgentApproval>;

export const PluginAgentDecision = z.object({
  id: Id,
  decision: z.enum(AGENT_APPROVAL_DECISIONS),
  /** The member who decides. */
  userId: Id,
  /** Tell the agent, so it goes on with the customer. */
  resume: z.boolean(),
});

export const PluginAgentDecided = PluginAgentApproval.extend({
  /** False when it was decided, expired or cancelled before: the row says how it stands. */
  decided: z.boolean(),
  /** Whether the agent took the outcome and answers the customer. */
  resumed: z.boolean(),
});

/** The most approvals `pluginApprovals` answers. */
export const AGENT_APPROVALS_MAX = 20;
