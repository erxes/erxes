import { AgentConversationKey, Id, type PluginAgentConversation } from '@erxes/core-contract';
import type { Db } from '@erxes/core-db';
import { z } from 'zod';
import { fail, notFound } from '~/http/errors';
import { activeInstallation } from '~/modules/plugins/pluginDelivery';
import type { AgentScope } from './agent';

/**
 * A conversation's key in its agent's storage, `<org>:<instance>:<conversation>`. Storage keys
 * are unique across organisations, and plugins pick their ids, so the organisation leads; the
 * plugin's ids are `AgentConversationKey`s, which have no colon, so none reaches another key.
 */
export const pluginAgentScopeKey = (
  orgId: string,
  { instance, conversation }: Pick<PluginAgentConversation, 'instance' | 'conversation'>,
) => `${orgId}:${instance}:${conversation}`;

const ScopeKey = z.tuple([Id, AgentConversationKey, AgentConversationKey]);

/** The conversation a plugin agent's scope names (`pluginAgentScopeKey`), in its own organisation only. */
export const pluginAgentConversation = (key: string, scope: AgentScope) => {
  const [orgId, instance, conversation] = ScopeKey.parse(scope.key.split(':'));

  if (orgId !== scope.orgId) throw new Error(`${scope.key} is not ${scope.orgId}'s conversation`);

  return { key, instance, conversation };
};

/**
 * The plugin's API address (null without one), while it is installed here with `agents:run`
 * granted and its manifest declares the agent; else 404 or 403 SCOPE_REQUIRED.
 */
export const declaredAgent = async (tx: Db, plugin: string, key: string) => {
  const installed = await activeInstallation(tx, plugin);

  if (!installed?.manifest?.agents?.some((agent) => agent.key === key)) throw notFound('Agent');

  if (!installed.scopes.includes('agents:run'))
    throw fail('SCOPE_REQUIRED', `${plugin} has no approval to run agents here (agents:run)`);

  return installed.manifest.api?.url ?? null;
};
