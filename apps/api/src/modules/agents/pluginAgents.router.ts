import { type PluginAgentConversation, PluginAgentFailed } from '@erxes/core-contract';
import { caller, db, type Db, requestOrgId, withOrg } from '@erxes/core-db';
import { can } from '~/http/access';
import { memberOf } from '~/http/auth';
import { fail, notFound } from '~/http/errors';
import { recordAudit } from '~/modules/audit/audit.service';
import { scoped, unscoped } from '~/orpc';
import { pluginAgentName } from './agent';
import { notifyRun, pluginTeamAgents } from './agents.service';
import { agentNamed, askAgent, removeAgent, startRun, storageKeyOf } from './host';
import { openThread } from '~/modules/assistant/threads.service';
import { declaredAgent, pluginAgentScopeKey, pluginInput, threadMember } from './pluginAgentScope';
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

const CHAT_PERMISSION = 'assistant.chat';

type Message = PluginAgentConversation & { text: string; forUserId?: string; shown?: string };

const messageOf = async ({ text, forUserId, shown, ...conversation }: Message) => {
  const orgId = requestOrgId();

  const { member, ...found } = await withOrg(orgId, async (tx) => ({
    ...(await conversationOf(tx, conversation)),
    member: await threadMember(tx, caller('plugin').plugin, conversation),
  }));

  if (shown && !member) throw notFound('Thread');

  if (forUserId && member && forUserId !== member) throw notFound('Member');

  const actsFor = member ?? forUserId;

  if (actsFor && !(await memberOf(orgId, actsFor))) throw notFound('Member');

  const input = pluginInput({
    plugin: found.plugin,
    text,
    forUserId,
    shown,
    inMemberChat: member !== null,
  });

  return { ...found, conversation, input };
};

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
    const { requestId, whenBusy, ...message } = input;
    const { plugin, agent, scope, conversation, input: draft } = await messageOf(message);

    const submission = await startRun(agent, scope, {
      ...draft,
      ...(requestId ? { requestId } : {}),
      ...(whenBusy ? { whenBusy } : {}),
    }).catch(busy);

    const stored = { orgId: scope.orgId, storageKey: storageKeyOf(agent, scope.key) };

    whenUnanswered(submission, stored, (reason, usage) =>
      notifyRun(
        scope.orgId,
        'core.plugin_agent.failed',
        PluginAgentFailed.parse({ ...conversation, plugin, reason, usage }),
      ),
    );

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
    await recordAudit(db(), {
      action: 'agent.conversation_restarted',
      targetType: 'agent',
      targetId: agent.name,
      targetLabel: scope.key,
    });

    return { ok: true as const };
  }),
  pluginTeam: scoped.agents.pluginTeam.handler(() => pluginTeamAgents(db())),
};
