import { caller, db, requestOrgId, withOrg } from '@erxes/core-db';
import { can } from '~/http/access';
import { memberOf } from '~/http/auth';
import { fail, notFound } from '~/http/errors';
import { portalActions, portalPluginsOf } from '~/modules/apiTools/portalActions';
import { openThread } from '~/modules/assistant/threads.service';
import { recordAudit } from '~/modules/audit/audit.service';
import { scoped, unscoped } from '~/orpc';
import { pluginAgentName } from './agent';
import { askAgent } from './agentRun';
import { approvalsIn, cancelWaiting } from './approvals';
import { removeAgent, storageKeyOf } from './host';
import { decideApproval } from './names';
import { conversationOf, conversationOutside, messageOf, submitToAgent } from './pluginAgentSubmit';
import { declaredAgent } from './pluginAgentScope';
import { conversationRuns } from './runs';
import { busy } from './storage';

const CHAT_PERMISSION = 'assistant.chat';

/** A plugin runs its own agents (the manifest's `agents`, scope `agents:run`). */
export const pluginAgentsRouter = {
  pluginThread: unscoped.agents.pluginThread.handler(async ({ input }) => {
    const orgId = requestOrgId();
    const { plugin } = caller('plugin');

    const member = await memberOf(orgId, input.forUserId);

    if (!member) throw notFound('Member');

    if (!can(member, CHAT_PERMISSION)) {
      throw fail('NOT_ALLOWED', `The member can't use the assistant (${CHAT_PERMISSION})`, {
        permission: CHAT_PERMISSION,
      });
    }

    return withOrg(orgId, async (tx) => {
      await declaredAgent(tx, plugin, input.key);

      const thread = await openThread(tx, {
        userId: input.forUserId,
        plugin,
        agentKey: input.key,
        instance: input.instance,
        title: input.title,
      });

      await recordAudit(tx, {
        action: 'agent.thread_opened',
        targetType: 'agent',
        targetId: pluginAgentName(plugin, input.key),
        targetLabel: thread.id,
      });

      return { threadId: thread.id };
    });
  }),
  pluginSubmit: unscoped.agents.pluginSubmit.handler(async ({ input }) => {
    await submitToAgent(input);

    return { ok: true as const };
  }),
  pluginAsk: unscoped.agents.pluginAsk.handler(async ({ input }) => {
    const { agent, scope, input: draft } = await messageOf(input);

    return askAgent(agent, scope, draft).catch(busy);
  }),
  pluginRuns: unscoped.agents.pluginRuns.handler(async ({ input }) => {
    const { agent, scope } = await conversationOutside(input);

    return { data: await conversationRuns(scope.orgId, storageKeyOf(agent, scope.key)) };
  }),
  pluginRestart: scoped.agents.pluginRestart.handler(async ({ input }) => {
    const { agent, scope } = await conversationOf(db(), input);

    await removeAgent(db(), agent, scope);
    await cancelWaiting(db(), { ...input, plugin: caller('plugin').plugin });
    await recordAudit(db(), {
      action: 'agent.conversation_restarted',
      targetType: 'agent',
      targetId: agent.name,
      targetLabel: scope.key,
    });

    return { ok: true as const };
  }),
  pluginActions: unscoped.agents.pluginActions.handler(async ({ input }) => {
    const { plugin } = caller('plugin');

    const plugins = await withOrg(requestOrgId(), async (tx) => {
      await declaredAgent(tx, plugin, input.key);

      return portalPluginsOf(tx, input.portalId);
    });

    return { data: await portalActions(plugins) };
  }),
  pluginApprovals: scoped.agents.pluginApprovals.handler(async ({ input }) => {
    const { plugin } = caller('plugin');

    await declaredAgent(db(), plugin, input.key);

    return { data: await approvalsIn(db(), { ...input, plugin }) };
  }),
  pluginDecide: unscoped.agents.pluginDecide.handler(({ input }) => decideApproval(input)),
};
