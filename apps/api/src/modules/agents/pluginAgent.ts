import {
  PluginAgentFinished,
  PluginAgentHandedOff,
  PluginAgentSetup,
  PluginAgentSetupRequest,
} from '@erxes/core-contract';
import { apiKeys, currentScope, customers, type Db, portals, withOrg } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { memberOf } from '~/http/auth';
import { fail } from '~/http/errors';
import { logger } from '~/logger';
import { pluginPermissionsOf } from '~/modules/plugins/installations.service';
import { activeInstallation, PluginAnswered } from '~/modules/plugins/pluginDelivery';
import { actionGuard } from './actionGuard';
import { type Agent, type AgentScope, pluginAgentName } from './agent';
import type { AgentAccess } from './agentApi';
import { agentSetup, servedSetup } from './agentSetup';
import { notifyRun } from './agents.service';
import { callPluginAgent, pluginKnowledge } from './pluginAgentCall';
import {
  declaredAgent,
  pluginAgentConversation,
  runMember,
  threadMember,
} from './pluginAgentScope';
import type { AgentToolCall } from './tool';

/** The most a setup answer may hold: instructions run to 12,000 characters. */
const SETUP_MAX_BYTES = 64_000;

const log = logger.child({ component: 'agents' });

const setupFailed = (plugin: string, why: string) => {
  log.warn({ plugin, why }, 'agents: a plugin agent setup failed');

  return fail(
    'AGENT_RUN_FAILED',
    currentScope()?.caller.type === 'plugin'
      ? `${plugin}'s agent setup failed: ${why}`
      : `${plugin}'s agent can't answer right now`,
  );
};

/** Asks the plugin what the conversation runs with, outside any transaction. */
const askSetup = async (plugin: string, url: string, request: PluginAgentSetupRequest) => {
  const answer = await callPluginAgent({
    plugin,
    url,
    key: request.key,
    ask: 'setup',
    orgId: request.orgId,
    body: PluginAgentSetupRequest.parse(request),
    maxBytes: SETUP_MAX_BYTES,
  }).catch((error: unknown) => {
    if (error instanceof PluginAnswered && error.status === 403) {
      throw fail('AGENT_REFUSED', `${plugin}'s agent doesn't take this conversation`, { plugin });
    }

    throw setupFailed(plugin, error instanceof Error ? error.message : String(error));
  });

  const parsed = PluginAgentSetup.safeParse(answer);

  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'answer'}: ${issue.message}`,
    );

    throw setupFailed(plugin, `it answered ${issues.join('; ')}`);
  }

  return parsed.data;
};

/** The setup's key is one made for this plugin's agents, and its portal and customer are here. */
export const checkSetup = async (tx: Db, plugin: string, setup: PluginAgentSetup) => {
  const [key] = setup.keyId
    ? await tx.select({ plugin: apiKeys.plugin }).from(apiKeys).where(eq(apiKeys.id, setup.keyId))
    : [{ plugin }];

  if (key?.plugin !== plugin) {
    throw fail('KEY_NOT_ALLOWED', `API key ${setup.keyId} is not one made for ${plugin}'s agents`, {
      rule: 'plugin',
    });
  }

  const [portal] = setup.portalId
    ? await tx.select({ id: portals.id }).from(portals).where(eq(portals.id, setup.portalId))
    : [{ id: null }];

  const [customer] = setup.customerId
    ? await tx
        .select({ id: customers.id })
        .from(customers)
        .where(eq(customers.id, setup.customerId))
    : [{ id: null }];

  if (!portal || !customer)
    throw setupFailed(
      plugin,
      `it named a ${portal ? 'customer' : 'portal'} this organisation doesn't have`,
    );
};

/** What the plugin answers now for the conversation, asked outside any transaction. */
export const setupNow = async (plugin: string, key: string, scope: AgentScope) => {
  const conversation = pluginAgentConversation(key, scope);

  const { url, userId, manifest } = await withOrg(scope.orgId, async (tx) => ({
    url: await declaredAgent(tx, plugin, key),
    userId: await threadMember(tx, plugin, conversation),
    manifest: (await activeInstallation(tx, plugin))?.manifest,
  }));

  if (!url) throw setupFailed(plugin, 'its manifest has no API address');

  const member = userId ? await memberOf(scope.orgId, userId) : null;

  const setup = await askSetup(plugin, url, {
    ...conversation,
    orgId: scope.orgId,
    userId,
    ...(userId ? { permissions: member ? pluginPermissionsOf(manifest, member) : [] } : {}),
  });

  return { conversation, url, userId, setup };
};

/** Whom a customer's conversation acts as: the setup's key, portal and customer. */
export const accessOf = (
  plugin: string,
  key: string,
  { keyId, portalId, customerId }: PluginAgentSetup,
): AgentAccess => ({
  actorId: pluginAgentName(plugin, key),
  keyId,
  portalId,
  customerId,
  keyless: keyId === null,
});

/** An agent under its owner's rules calls as itself: a member's rights would widen or bend them. */
const forNoMember = async (call: AgentToolCall) => {
  if (await runMember(call)) throw new Error('An agent with action rules acts for no member');

  return null;
};

/**
 * One of a plugin's agents (the manifest's `agents`). Each time a server opens one of its
 * conversations, also from the recovery sweep, core asks the plugin's
 * `<api.url>/agents/<key>/setup` what it runs with. Each run's answer goes back to that plugin
 * alone as `core.plugin_agent.finished`, then `core.plugin_agent.handed_off`.
 */
export const pluginAgent = (plugin: string, key: string): Agent => {
  const name = pluginAgentName(plugin, key);

  return {
    name,
    setup: async (scope) => {
      const { conversation, url, userId, setup } = await setupNow(plugin, key, scope);

      const to = { ...conversation, plugin };

      if (userId && setup.portalId) {
        throw setupFailed(plugin, "it named a portal for a member's chat");
      }

      const { portalId, customerId } = setup;

      const guard = setup.actions
        ? actionGuard({ ...conversation, orgId: scope.orgId, plugin, portalId, customerId }, () =>
            setupNow(plugin, key, scope).then((now) => now.setup),
          )
        : undefined;

      const made = await withOrg(scope.orgId, async (tx) => {
        await checkSetup(tx, plugin, setup);

        return agentSetup(tx, scope, {
          ...setup,
          ...accessOf(plugin, key, setup),
          actorUserId: userId,
          usedBy: { source: 'plugin_agent', plugin, agentKey: key, userId },
          owner: { ownerKind: 'plugin_agent', ownerId: `${plugin}.${key}` },
          trusted: setup.audience === 'team',
          member: guard ? forNoMember : userId ? () => Promise.resolve(userId) : runMember,
          ...(guard ? { guard } : {}),
          ...(setup.knowledge
            ? { searchKnowledge: pluginKnowledge(plugin, url, scope.orgId, conversation) }
            : {}),
          finished: async ({ answer, blocks, handOff, usage }) => {
            const finished = PluginAgentFinished.parse({ ...to, answer, blocks, usage });

            await notifyRun(scope.orgId, 'core.plugin_agent.finished', finished);

            if (handOff) {
              const payload = PluginAgentHandedOff.parse({ ...to, reason: handOff.reason });

              await notifyRun(scope.orgId, 'core.plugin_agent.handed_off', payload);
            }
          },
        });
      });

      return servedSetup(made);
    },
  };
};
