import { AgentFinished, AgentHandedOff } from '@erxes/core-contract';
import { withOrg } from '@erxes/core-db';
import { type Agent, madeAgentName } from './agent';
import { agentSetup, servedSetup } from './agentSetup';
import { chatOf, tryKey } from './agentChats.service';
import { agentOrThrow, notifyRun } from './agents.service';
import { chargeTo } from './usage';

/**
 * An agent an admin made. It calls the API by its key's rules, and with a portal also the
 * portal's guest routes, and its customer's own when the conversation is with one. A run's
 * answer goes to the plugin that talks in the conversation as `core.agent.finished`, then
 * `core.agent.handed_off` when it gave the conversation to a person.
 */
export const madeAgent = (id: string): Agent => ({
  name: madeAgentName(id),
  setup: async (scope) =>
    servedSetup(
      await withOrg(scope.orgId, async (tx) => {
        const row = await agentOrThrow(tx, id);
        const chat = await chatOf(tx, id, scope.key);

        return agentSetup(tx, scope, {
          ...row,
          actorId: id,
          actorUserId: null,
          owner: { ownerKind: 'agent', ownerId: id },
          trusted: chat === null && scope.key.startsWith(tryKey('')),
          audience: 'customer',
          customerId: chat?.customerId ?? null,
          ...(chat && {
            finished: async ({ answer, blocks, handOff, usage }) => {
              const to = { agentId: id, plugin: chat.plugin, key: scope.key };
              const finished = AgentFinished.parse({ ...to, answer, blocks, usage });

              await chargeTo(scope.orgId, row)(usage);
              await notifyRun(scope.orgId, 'core.agent.finished', finished);

              if (handOff) {
                const payload = AgentHandedOff.parse({ ...to, reason: handOff.reason });

                await notifyRun(scope.orgId, 'core.agent.handed_off', payload);
              }
            },
          }),
        });
      }),
    ),
});
