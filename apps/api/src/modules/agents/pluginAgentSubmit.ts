import type { InputSubmissionDraft } from '@earendil-works/pi-durable';
import { type PluginAgentConversation, PluginAgentFailed } from '@erxes/core-contract';
import { caller, type Db, requestOrgId, withOrg } from '@erxes/core-db';
import { memberOf } from '~/http/auth';
import { notFound } from '~/http/errors';
import { pluginAgentName } from './agent';
import { startRun } from './agentRun';
import { notifyRun } from './agents.service';
import { storageKeyOf } from './host';
import { agentNamed } from './names';
import { declaredAgent, pluginAgentScopeKey, pluginInput, threadMember } from './pluginAgentScope';
import { whenUnanswered } from './runs';
import { busy } from './storage';

/** The calling plugin's agent and one conversation's scope, once its manifest declares it (else 404). */
export const conversationOf = async (client: Db, input: PluginAgentConversation) => {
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
export const conversationOutside = (input: PluginAgentConversation) =>
  withOrg(requestOrgId(), (tx) => conversationOf(tx, input));

type Message = PluginAgentConversation & { text: string; forUserId?: string; shown?: string };

export const messageOf = async ({ text, forUserId, shown, ...conversation }: Message) => {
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

/** Starts a run of the calling plugin's agent and returns; the plugin hears if it gives no answer. */
export const submitToAgent = async ({
  requestId,
  whenBusy,
  ...message
}: Message & Pick<InputSubmissionDraft, 'requestId' | 'whenBusy'>) => {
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
};
