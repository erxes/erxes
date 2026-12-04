import {
  PluginAgentFinished,
  PluginAgentHandedOff,
  PluginAgentSetup,
  PluginAgentSetupRequest,
} from '@erxes/core-contract';
import { apiKeys, currentScope, customers, type Db, newId, portals, withOrg } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { memberOf } from '~/http/auth';
import { fail } from '~/http/errors';
import { logger } from '~/logger';
import { jsonOf } from '~/modules/apiTools/results';
import { pluginPermissionsOf } from '~/modules/plugins/installations.service';
import {
  activeInstallation,
  deliverToPlugin,
  PluginAnswered,
} from '~/modules/plugins/pluginDelivery';
import { type Agent, pluginAgentName } from './agent';
import { agentSetup } from './agentSetup';
import { agentRunBy, notifyRun } from './agents.service';
import {
  declaredAgent,
  pluginAgentConversation,
  runMember,
  threadMember,
} from './pluginAgentScope';

const CORE_AGENT_TYP = 'erxes-core-agent+jwt';

/** The most a setup answer may hold: instructions run to 12,000 characters. */
const SETUP_MAX_BYTES = 64_000;

const SETUP_TIMEOUT_MS = 10_000;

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
  const answer = await deliverToPlugin({
    plugin,
    url,
    path: `/agents/${request.key}/setup`,
    orgId: request.orgId,
    kind: 'agent',
    id: newId(),
    body: JSON.stringify(PluginAgentSetupRequest.parse(request)),
    typ: CORE_AGENT_TYP,
    headers: { 'User-Agent': 'erxes-agents/1' },
    timeoutMs: SETUP_TIMEOUT_MS,
    maxBytes: SETUP_MAX_BYTES,
  }).catch((error: unknown) => {
    if (error instanceof PluginAnswered && error.status === 403) {
      throw fail('AGENT_REFUSED', `${plugin}'s agent doesn't take this conversation`, { plugin });
    }

    throw setupFailed(plugin, error instanceof Error ? error.message : String(error));
  });

  const parsed = PluginAgentSetup.safeParse(jsonOf(answer));

  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'answer'}: ${issue.message}`,
    );

    throw setupFailed(plugin, `it answered ${issues.join('; ')}`);
  }

  return parsed.data;
};

const ownSetup = async (tx: Db, plugin: string, setup: PluginAgentSetup) => {
  const { instructions, provider, model, web, keyId } = setup;

  if (instructions === undefined) throw setupFailed(plugin, 'it named no instructions');

  const [key] = keyId
    ? await tx.select({ plugin: apiKeys.plugin }).from(apiKeys).where(eq(apiKeys.id, keyId))
    : [{ plugin }];

  if (key?.plugin !== plugin) {
    throw fail('KEY_NOT_ALLOWED', `API key ${keyId} is not one made for ${plugin}'s agents`, {
      rule: 'plugin',
    });
  }

  return { instructions, provider, model, web, keyId };
};

const runsWith = async (tx: Db, plugin: string, setup: PluginAgentSetup) => {
  if (!setup.agentId) return ownSetup(tx, plugin, setup);

  const agent = await agentRunBy(tx, plugin, setup.agentId);
  const { provider, model, web } = agent;
  const instructions = [agent.instructions, setup.instructions ?? []].flat().join('\n\n');

  return { instructions, provider, model, web, keyId: setup.apiTools ? agent.keyId : null };
};

const checkSetup = async (tx: Db, plugin: string, setup: PluginAgentSetup) => {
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

      const to = { ...conversation, plugin };

      if (userId && setup.portalId) {
        throw setupFailed(plugin, "it named a portal for a member's chat");
      }

      return withOrg(scope.orgId, async (tx) => {
        await checkSetup(tx, plugin, setup);

        return agentSetup(tx, scope, {
          ...setup,
          ...(await runsWith(tx, plugin, setup)),
          actorId: name,
          member: userId ? () => Promise.resolve(userId) : runMember,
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
    },
  };
};
