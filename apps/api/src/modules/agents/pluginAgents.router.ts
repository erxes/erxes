import { type PluginAgentConversation, PluginAgentFailed } from '@erxes/core-contract';
import { caller, db, type Db, requestOrgId, withOrg } from '@erxes/core-db';
import { memberOf } from '~/http/auth';
import { notFound } from '~/http/errors';
import { recordAudit } from '~/modules/audit/audit.service';
import { scoped, unscoped } from '~/orpc';
import { pluginAgentName } from './agent';
import { notifyRun } from './agents.service';
import { agentNamed, askAgent, removeAgent, startRun, storageKeyOf } from './host';
import { declaredAgent, pluginAgentScopeKey, pluginInput } from './pluginAgentScope';
import { conversationRuns, whenUnanswered } from './runs';
import { busy } from './storage';

/** The calling plugin's agent and one conversation's scope, once its manifest declares it (else 404). */
const conversationOf = async (client: Db, input: PluginAgentConversation) => {
  const { plugin } = caller('plugin');
  const orgId = requestOrgId();

  await declaredAgent(client, plugin, input.key);

  return {
    plugin,
    agent: agentNamed(pluginAgentName(plugin, input.key)),
    scope: { orgId, key: pluginAgentScopeKey(orgId, input) },
  };
};

/** The same, read in a short transaction, for a run that goes on outside one. */
const conversationOutside = (input: PluginAgentConversation) =>
  withOrg(requestOrgId(), (tx) => conversationOf(tx, input));

const ensureMember = async (forUserId: string | undefined) => {
  if (forUserId && !(await memberOf(requestOrgId(), forUserId))) throw notFound('Member');
};

/** A plugin runs its own agents (the manifest's `agents`, scope `agents:run`). */
export const pluginAgentsRouter = {
  pluginSubmit: unscoped.agents.pluginSubmit.handler(async ({ input }) => {
    const { text, requestId, forUserId, ...conversation } = input;
    const { plugin, agent, scope } = await conversationOutside(conversation);

    await ensureMember(forUserId);

    const submission = await startRun(agent, scope, {
      ...pluginInput(text, forUserId),
      ...(requestId ? { requestId } : {}),
    }).catch(busy);

    whenUnanswered(submission, (reason) =>
      notifyRun(
        scope.orgId,
        'core.plugin_agent.failed',
        PluginAgentFailed.parse({ ...conversation, plugin, reason }),
      ),
    );

    return { ok: true as const };
  }),
  pluginAsk: unscoped.agents.pluginAsk.handler(
    async ({ input: { text, forUserId, ...conversation } }) => {
      const { agent, scope } = await conversationOutside(conversation);

      await ensureMember(forUserId);

      return askAgent(agent, scope, pluginInput(text, forUserId)).catch(busy);
    },
  ),
  pluginRuns: unscoped.agents.pluginRuns.handler(async ({ input }) => {
    const { agent, scope } = await conversationOutside(input);

    return { data: await conversationRuns(scope.orgId, storageKeyOf(agent, scope.key)) };
  }),
  pluginRestart: scoped.agents.pluginRestart.handler(async ({ input }) => {
    const { agent, scope } = await conversationOf(db(), input);

    await removeAgent(db(), agent, scope);
    await recordAudit(db(), {
      action: 'agent.conversation_restarted',
      targetType: 'agent',
      targetId: agent.name,
      targetLabel: scope.key,
    });

    return { ok: true as const };
  }),
};
