import {
  Currency,
  type PluginAgentActions,
  type PluginAgentConversation,
  type PluginAgentRule,
} from '@erxes/core-contract';
import { type Db, withOrg } from '@erxes/core-db';
import { z } from 'zod';
import { logger } from '~/logger';
import type { ActionGuard } from '~/modules/apiTools/calls';
import type { ApiProcedure } from '~/modules/apiTools/catalog';
import { type CallAnswer, held, refusal } from '~/modules/apiTools/results';
import { askFirst, lockAction, type NewCall, recordCall, settling, spentToday } from './approvals';

const log = logger.child({ component: 'agents' });

/** What the plugin says now of the conversation a call comes from. */
export interface RulesNow {
  portalId: string | null;
  customerId: string | null;
  actions?: PluginAgentActions | undefined;
}

export type GuardedConversation = PluginAgentConversation & {
  orgId: string;
  plugin: string;
  portalId: string | null;
  customerId: string | null;
};

const Money = z.object({ amount: z.int().min(0), currency: Currency });

/** The money the call itself carries, where its route says it is; null when it names none. */
const moneyOf = ({ amountIn }: ApiProcedure, input: Record<string, unknown>) =>
  amountIn
    ? (Money.safeParse({ amount: input[amountIn.amount], currency: input[amountIn.currency] })
        .data ?? null)
    : null;

export const ruleOf = (
  { rules, otherwise }: PluginAgentActions,
  procedure: string,
): Pick<PluginAgentRule, 'action' | 'limitAmount' | 'limitCurrency'> =>
  rules.find((rule) => rule.procedure === procedure) ?? {
    action: otherwise,
    limitAmount: null,
    limitCurrency: null,
  };

/** Another portal's or customer's conversation than the one the agent's tokens are for. */
export const isOther = (
  before: Pick<RulesNow, 'portalId' | 'customerId'>,
  now: Pick<RulesNow, 'portalId' | 'customerId'>,
) =>
  before.portalId !== now.portalId ||
  (before.customerId !== null && before.customerId !== now.customerId);

const OFF = refusal(
  'ACTION_OFF',
  "This isn't something you may do here, and nothing was done. Don't try it again.",
);

const WAITING = held(
  'WAITING_FOR_APPROVAL',
  'Nothing was done yet: a person on the team must say yes first. Tell the customer in one short line, in their language, that you asked a teammate and will write here once they answer. Never say it is done.',
);

const TOO_MANY = refusal(
  'TOO_MANY_WAITING',
  'Other requests in this conversation still wait for a person, so nothing was asked or done. Tell the customer the team will answer them first.',
);

const inTest = (asks: boolean) =>
  held(
    asks ? 'TEST_ASK' : 'TEST_ALLOW',
    asks
      ? 'This is a test, so nobody was asked and nothing was done. With a real customer a person would have to say yes first: answer as you would then.'
      : 'This is a test, so nothing was done. With a real customer the call would have been made: answer as if it was.',
  );

type Rule = ReturnType<typeof ruleOf>;

/** Whether the call and today's others stay within the rule's limit; without one, any does. */
const fits = async (tx: Db, call: NewCall, { limitAmount, limitCurrency }: Rule) => {
  if (limitAmount === null) return true;

  if (call.amount === null || call.currency !== limitCurrency) return false;

  return (await spentToday(tx, call)) + call.amount <= limitAmount;
};

/** Keeps the call as the agent's own when its rule lets it make it; else null. */
const asItsOwn = async (tx: Db, call: NewCall, rule: Rule) => {
  if (rule.action !== 'allow') return null;

  await lockAction(tx, call);

  return (await fits(tx, call, rule))
    ? recordCall(tx, { ...call, asked: false, status: 'running' })
    : null;
};

/**
 * Holds a plugin agent's changes to its owner's rules (`PluginAgentActions`), asked of the plugin
 * again before each one, so a rule, a takeover or a deleted agent counts at once. The amount is
 * the one in the very input the call is made with. Without a clear answer nothing is called.
 */
export const actionGuard =
  (conversation: GuardedConversation, rulesNow: () => Promise<RulesNow>): ActionGuard =>
  async ({ procedure, input }, make): Promise<CallAnswer> => {
    const now = await rulesNow().catch((error: unknown) => {
      log.warn(
        { err: error, plugin: conversation.plugin, procedure: procedure.name },
        "agents: could not read a plugin agent's rules, so its call was not made",
      );

      return null;
    });

    if (!now) return refusal('RULES_UNAVAILABLE', "This can't be done right now; nothing was done");

    if (!now.actions || isOther(conversation, now)) return OFF;

    const rule = ruleOf(now.actions, procedure.name);

    if (rule.action === 'never') return OFF;

    const money = moneyOf(procedure, input);
    const { orgId } = conversation;

    const call: NewCall = {
      ...conversation,
      customerId: now.customerId,
      procedure: procedure.name,
      summary: procedure.summary || procedure.name,
      input,
      amount: money?.amount ?? null,
      currency: money?.currency ?? null,
    };

    if (now.actions.test) {
      const makes = rule.action === 'allow' && (await withOrg(orgId, (tx) => fits(tx, call, rule)));

      return inTest(!makes);
    }

    // A call with money is kept without a limit too, so one set later counts it.
    if (rule.action === 'allow' && rule.limitAmount === null && !money) return make();

    const own = await withOrg(orgId, (tx) => asItsOwn(tx, call, rule));

    if (own) return settling(orgId, own, make);

    return (await withOrg(orgId, (tx) => askFirst(tx, call))) ? WAITING : TOO_MANY;
  };
