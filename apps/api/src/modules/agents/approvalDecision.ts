import type {
  PluginAgentConversation,
  PluginAgentDecision,
  PluginAgentSetup,
} from '@erxes/core-contract';
import { caller, requestOrgId, withOrg } from '@erxes/core-db';
import { ORPCError } from '@orpc/server';
import type { z } from 'zod';
import { memberOf } from '~/http/auth';
import { fail, notFound } from '~/http/errors';
import { logger } from '~/logger';
import { callProcedure } from '~/modules/apiTools/calls';
import { bounded, type CallAnswer } from '~/modules/apiTools/results';
import { recordAudit } from '~/modules/audit/audit.service';
import { isOther, ruleOf } from './actionGuard';
import { type AgentScope, pluginAgentName } from './agent';
import { agentApi, callerOfKey } from './agentApi';
import { approvalOf, claim, settleOverdue, settling } from './approvals';
import { accessOf, checkSetup, setupNow } from './pluginAgent';
import { pluginAgentScopeKey } from './pluginAgentScope';
import { submitToAgent } from './pluginAgentSubmit';

const log = logger.child({ component: 'agents' });

type Approval = NonNullable<Awaited<ReturnType<typeof approvalOf>>>;

const keyOf = ({ agentKey, instance, conversation }: Approval): PluginAgentConversation => ({
  key: agentKey,
  instance,
  conversation,
});

const read = (id: string) =>
  withOrg(requestOrgId(), async (tx) => {
    const { plugin } = caller('plugin');

    await settleOverdue(tx, plugin);

    const row = await approvalOf(tx, plugin, id);

    if (!row) throw notFound('Approval');

    return row;
  });

/** Core signs erxes support in as an owner, but only the team acts for its customers. */
const decider = async (userId: string) => {
  const member = await memberOf(requestOrgId(), userId);

  if (!member) throw notFound('Member');

  if (member.support) {
    throw fail('NOT_ALLOWED', "erxes support can't decide what an agent does for a customer", {
      permission: 'agents:run',
    });
  }

  return member.userId;
};

const OFF_NOW = 'The agent may no longer do this here';

/** What the plugin says of the conversation now, or why the call may no longer be made. */
const recheck = async (approval: Approval) => {
  const { orgId, plugin, agentKey } = approval;
  const scope = { orgId, key: pluginAgentScopeKey(orgId, approval) };

  // The plugin refuses the conversation for good; any other failure may pass, so the request waits.
  const now = await setupNow(plugin, agentKey, scope).catch((error: unknown) => {
    if (error instanceof ORPCError && error.code === 'AGENT_REFUSED') return null;

    throw error;
  });

  if (!now) return { reason: OFF_NOW };

  const { setup } = now;
  const { actions } = setup;

  await withOrg(orgId, (tx) => checkSetup(tx, plugin, setup));

  const reason =
    !actions || actions.test || ruleOf(actions, approval.procedure).action === 'never'
      ? OFF_NOW
      : isOther(approval, setup) || approval.customerId !== setup.customerId
        ? 'The conversation is with another customer or portal now'
        : null;

  return reason === null ? { reason, setup, scope } : { reason };
};

/** Makes exactly the stored call, past the rules a person just answered for. */
const make = async (
  approval: Approval,
  { setup, scope }: { setup: PluginAgentSetup; scope: AgentScope },
) => {
  const { orgId, plugin, agentKey, procedure, input } = approval;
  const access = accessOf(plugin, agentKey, setup);
  const { tools } = await withOrg(orgId, (tx) => agentApi(tx, scope, access));

  if (!tools) throw new Error('The agent reaches no API');

  return callProcedure(
    {
      ...tools,
      caller: () => callerOfKey(orgId, access.keyId),
      guard: (_call, now) => now(),
    },
    procedure,
    input,
  );
};

const HAND_OVER = 'say plainly that a person will help, and call handOff';

/** What the agent hears of the outcome; it reads the route's own answer, such as a payment link. */
const toldOf = ({ summary, status, reason }: Approval, answer: CallAnswer | null) => {
  const about = `[From erxes, not the customer] Your request "${summary}"`;

  if (status === 'declined')
    return `${about}: a teammate said no, and nothing was done. Tell the customer kindly that this can't be done, and offer a person. Don't ask for it again.`;

  if (status === 'done')
    return `${about}: a teammate said yes, and it is done. The answer: ${JSON.stringify(answer && bounded(answer)).slice(0, 15_000)} Tell the customer in one or two short lines, in their language, with what they need from it. Don't call it again.`;

  return status === 'failed'
    ? `${about}: a teammate said yes, but it failed: ${reason}. Don't try it again: ${HAND_OVER}.`
    : `${about}: a teammate said yes, but nobody knows yet whether it went through. Don't try it again: ${HAND_OVER}.`;
};

/** Tells the agent, once; false when it can't take it now. */
const tell = (approval: Approval, answer: CallAnswer | null) =>
  submitToAgent({
    ...keyOf(approval),
    text: toldOf(approval, answer),
    requestId: `approval-${approval.id}`,
  }).then(
    () => true,
    (error: unknown) => {
      log.warn(
        { err: error, approvalId: approval.id },
        'agents: could not tell an agent the answer',
      );

      return false;
    },
  );

const claimed = (approval: Approval, status: 'running' | 'declined', decidedBy: string) =>
  withOrg(approval.orgId, async (tx) => {
    const row = await claim(tx, approval.id, { status, decidedBy });

    if (row)
      await recordAudit(tx, {
        action: status === 'declined' ? 'agent.call_declined' : 'agent.call_approved',
        targetType: 'agent',
        targetId: pluginAgentName(approval.plugin, approval.agentKey),
        targetLabel: approval.summary,
        metadata: { approvalId: approval.id, procedure: approval.procedure, decidedBy },
      });

    return row;
  });

/**
 * Says yes or no to a stored call for a member. Only the caller that moves the row on from
 * `waiting` makes the call, so a second yes, a retry or a late one reads how it stands.
 */
export const decideStoredCall = async ({
  id,
  decision,
  userId,
  resume,
}: z.output<typeof PluginAgentDecision>) => {
  const decidedBy = await decider(userId);
  const approval = await read(id);
  const asItStands = async () => ({ ...(await read(id)), decided: false, resumed: false });

  if (approval.status !== 'waiting') return { ...approval, decided: false, resumed: false };

  if (decision === 'decline') {
    const declined = await claimed(approval, 'declined', decidedBy);

    return declined
      ? { ...declined, decided: true, resumed: resume && (await tell(declined, null)) }
      : asItStands();
  }

  const now = await recheck(approval);

  if (now.reason !== null) {
    const { reason } = now;

    await withOrg(approval.orgId, (tx) => claim(tx, id, { status: 'cancelled', reason }));

    return asItStands();
  }

  const running = await claimed(approval, 'running', decidedBy);

  if (!running) return asItStands();

  const answer = await settling(approval.orgId, id, () => make(running, now)).catch(
    (error: unknown) => {
      log.error({ err: error, approvalId: id }, 'agents: an approved call ended without an answer');

      return null;
    },
  );

  const settled = await read(id);

  return { ...settled, decided: true, resumed: resume && (await tell(settled, answer)) };
};
