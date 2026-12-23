import { AgentFinished, AgentHandedOff } from '@erxes/core-contract';
import { withOrg } from '@erxes/core-db';
import { type Agent, madeAgentName } from './agent';
import { agentSetup, servedSetup } from './agentSetup';
import { chatOf, triedBy } from './agentChats.service';
import { agentOrThrow, notifyRun } from './agents.service';

/**
 * Team previews run as the employee on behalf of the member. Customer messages use
 * the customer key and portal routes. Only the sending plugin receives the answer.
 */
export const madeAgent = (id: string): Agent => ({
  name: madeAgentName(id),
  setup: async (scope) =>
    servedSetup(
      await withOrg(scope.orgId, async (tx) => {
        const row = await agentOrThrow(tx, id);
        const chat = await chatOf(tx, id, scope.key);
        const tried = chat === null ? triedBy(scope.key) : null;

        const preview =
          tried && row.inTeam && row.userId ? { employeeId: row.userId, memberId: tried } : null;

        return agentSetup(tx, scope, {
          ...row,
          actorId: id,
          actorUserId: null,
          usedBy: { source: 'agent', agentId: id, userId: tried },
          owner: { ownerKind: 'agent', ownerId: id },
          trusted: tried !== null,
          audience: preview ? 'team' : 'customer',
          ...(preview && { employeePreview: preview, keyId: null, portalId: null }),
          customerId: chat?.customerId ?? null,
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
