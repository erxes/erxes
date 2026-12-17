import { AgentFinished, AgentHandedOff } from '@erxes/core-contract';
import { withOrg } from '@erxes/core-db';
import { type Agent, madeAgentName } from './agent';
import { agentSetup, servedSetup } from './agentSetup';
import { chatOf, triedBy } from './agentChats.service';
import { agentOrThrow, notifyRun } from './agents.service';
import { pluginKnowledge } from './pluginAgentCall';
import { declaredAgent } from './pluginAgentScope';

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
        const tried = chat === null ? triedBy(scope.key) : null;
        const url = chat?.knowledge ? await declaredAgent(tx, chat.plugin, chat.knowledge) : null;

        return agentSetup(tx, scope, {
          ...row,
          actorId: id,
          actorUserId: null,
          usedBy: { source: 'agent', agentId: id, userId: tried },
          owner: { ownerKind: 'agent', ownerId: id },
          trusted: tried !== null,
          audience: 'customer',
          customerId: chat?.customerId ?? null,
          ...(chat?.knowledge &&
            url && {
              searchKnowledge: pluginKnowledge(chat.plugin, url, scope.orgId, {
                key: chat.knowledge,
                instance: id,
                conversation: scope.key,
              }),
            }),
          ...(chat && {
            finished: async ({ answer, blocks, handOff, usage }) => {
              const to = { agentId: id, plugin: chat.plugin, key: scope.key };
              const finished = AgentFinished.parse({ ...to, answer, blocks, usage });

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
