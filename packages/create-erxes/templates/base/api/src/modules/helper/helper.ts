import type { PluginAgentSetupRequest } from '@erxes/core-contract';
import type { DeliveredEvent, PluginAgentSetupAnswer } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { AGENTS, core, PERMISSIONS } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { items } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { callsCore } from '#/orpc.ts';

/**
 * What the helper runs with in one conversation about item `instance`: core asks
 * `/api/agents/helper/setup` each time it opens the conversation. Null for an item this
 * organisation doesn't have, and in a member's chat (`userId`, who picks the item) for one who
 * may not view items. It talks with team members (`audience: 'team'`). It has no API
 * key, so it answers from these instructions alone; name `keyId` (a key a member made for this
 * plugin) to let it call erxes' API, then only as far as both the key and the asking member may.
 */
export const helperSetup = async (
  request: PluginAgentSetupRequest,
): Promise<PluginAgentSetupAnswer | null> => {
  const [item] = await withOrg(request.orgId, (tx) =>
    tx.select().from(items).where(eq(items.id, request.instance)).limit(1),
  );

  if (!item || (request.userId && !request.permissions?.includes(PERMISSIONS.view))) return null;

  return {
    audience: 'team',
    instructions: [
      `You answer team members' questions about the item "${item.name}".`,
      `Its description: ${item.description || 'none yet'}.`,
      'Say so when the description does not answer the question.',
    ].join('\n'),
  };
};

const PluginAgentEvent = z.object({
  key: z.string(),
  instance: z.string(),
  conversation: z.string(),
  answer: z.string().optional(),
  reason: z.string().optional(),
});

/** A run's end from core (`core.plugin_agent.*`): runs started with `pluginSubmit` end here. */
export const onAgentEvent = (event: DeliveredEvent) => {
  if (!event.type.startsWith('core.plugin_agent.')) return;

  const run = PluginAgentEvent.parse(event.data.payload);

  logger.info({ type: event.type, orgId: event.organizationId, ...run }, 'helper run ended');
};

/**
 * A member asks the helper about one item and waits for its answer, in their own conversation.
 * The run acts for them (`forUserId`): it never does more than they may.
 */
const ask = callsCore(PERMISSIONS.view)
  .route({ summary: 'Ask the helper about an item' })
  .input(z.object({ id: z.string().min(1).max(128), text: z.string().trim().min(1).max(2000) }))
  .output(z.object({ answer: z.string() }))
  .handler(async ({ input, context: { member } }) => {
    const { answer } = await core
      .forOrg(member.orgId)
      .agents.pluginAsk({
        key: AGENTS.helper,
        instance: input.id,
        conversation: member.userId,
        forUserId: member.userId,
        text: input.text,
      })
      .catch((error: unknown) => {
        throw new ORPCError('BAD_GATEWAY', {
          message: 'The helper could not answer',
          cause: error,
        });
      });

    return { answer };
  });

export const helperProcedures = { ask };
