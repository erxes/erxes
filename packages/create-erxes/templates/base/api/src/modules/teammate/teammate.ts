import {
  AgentConversationKey,
  BotNotification,
  type PluginAgentSetupRequest,
} from '@erxes/core-contract';
import type { DeliveredEvent, PluginAgentSetupAnswer } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { AGENTS, core, PERMISSIONS } from '#/core.ts';
import { logger } from '#/logger.ts';
import { callsCore } from '#/orpc.ts';

export const teammateSetup = (request: PluginAgentSetupRequest): PluginAgentSetupAnswer => ({
  audience: 'team',
  agentId: request.instance,
});

const taskOf = (notice: BotNotification) =>
  [notice.title, notice.entityType && `${notice.entityType} ${notice.entityId}`, notice.noteBody]
    .filter(Boolean)
    .join('\n\n');

export const onNotification = async (event: DeliveredEvent) => {
  if (event.type !== 'core.notification.created') return;

  const notice = BotNotification.parse(event.data.payload);
  const agents = core.forOrg(event.organizationId).agents;
  const { data } = await agents.pluginTeam();
  const agent = data.find((one) => one.userId === notice.userId);

  if (!agent) return;

  const record = AgentConversationKey.safeParse(notice.entityId);

  await agents.pluginSubmit({
    key: AGENTS.teammate,
    instance: agent.id,
    conversation: record.success ? record.data : 'inbox',
    text: taskOf(notice),
    requestId: event.id,
    ...(notice.actorType === 'user' && notice.actorId ? { forUserId: notice.actorId } : {}),
  });

  logger.info({ orgId: event.organizationId, agentId: agent.id }, 'teammate started a run');
};

const list = callsCore(PERMISSIONS.view)
  .route({ summary: 'List the team agents this plugin runs' })
  .output(z.array(z.object({ id: z.string(), name: z.string(), readsOnly: z.boolean() })))
  .handler(async ({ context: { member } }) => {
    const { data } = await core.forOrg(member.orgId).agents.pluginTeam();

    return data.map(({ id, name, keyRules }) => ({
      id,
      name,
      readsOnly: ![
        ...Object.values(keyRules.areas),
        ...Object.values(keyRules.pluginAccess),
      ].includes('write'),
    }));
  });

const ask = callsCore(PERMISSIONS.view)
  .route({ summary: 'Ask a team agent this plugin runs' })
  .input(
    z.object({ agentId: z.string().min(1).max(128), text: z.string().trim().min(1).max(2000) }),
  )
  .output(z.object({ answer: z.string() }))
  .handler(async ({ input, context: { member } }) => {
    const { answer } = await core
      .forOrg(member.orgId)
      .agents.pluginAsk({
        key: AGENTS.teammate,
        instance: input.agentId,
        conversation: member.userId,
        forUserId: member.userId,
        text: input.text,
      })
      .catch((error: unknown) => {
        throw new ORPCError('BAD_GATEWAY', { message: 'The agent could not answer', cause: error });
      });

    return { answer };
  });

export const teammateProcedures = { list, ask };
