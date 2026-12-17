import { AGENT_RUNS_MAX } from '@erxes/core-contract';
import { agentChats, caller, customers, type Db, requestOrgId } from '@erxes/core-db';
import { and, desc, eq } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { recordAudit } from '~/modules/audit/audit.service';
import { madeAgentName } from './agent';
import { agentOrThrow } from './agents.service';
import { removeAgent as removeConversation } from './host';
import { agentNamed } from './names';
import { declaredAgent } from './pluginAgentScope';

export const refuseUnknownCustomer = async (client: Db, customerId: string) => {
  const [found] = await client
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1);

  if (!found) throw notFound('Customer');
};

/**
 * The first message fixes the plugin, customer and knowledge source for this conversation.
 */
export const openChat = async (
  client: Db,
  input: Pick<typeof agentChats.$inferSelect, 'agentId' | 'key' | 'customerId' | 'knowledge'>,
) => {
  const { plugin } = caller('plugin');

  if (input.customerId !== null) await refuseUnknownCustomer(client, input.customerId);

  if (input.knowledge && !(await declaredAgent(client, plugin, input.knowledge))) {
    throw notFound('Agent knowledge endpoint');
  }

  await client
    .insert(agentChats)
    .values({ ...input, plugin })
    .onConflictDoNothing();

  const [chat] = await client
    .select()
    .from(agentChats)
    .where(and(eq(agentChats.agentId, input.agentId), eq(agentChats.key, input.key)))
    .limit(1);

  if (!chat || chat.plugin !== plugin) throw notFound('Agent conversation');

  if (chat.knowledge !== input.knowledge) {
    const message = 'This conversation uses different knowledge. Start a new one';

    throw fail('INVALID_INPUT', message, { issues: [{ path: ['knowledge'], message }] });
  }

  if (chat.customerId !== input.customerId) {
    const message = 'This conversation is with another customer; start a new one';

    throw fail('INVALID_INPUT', message, { issues: [{ path: ['customerId'], message }] });
  }

  return chat;
};

export const chatOf = async (client: Db, agentId: string, key: string) => {
  const [chat] = await client
    .select()
    .from(agentChats)
    .where(and(eq(agentChats.agentId, agentId), eq(agentChats.key, key)))
    .limit(1);

  return chat ?? null;
};

/** A member's own conversation with an agent from its page. */
export const tryKey = (userId: string) => `try-${userId}`;

export const triedBy = (key: string) =>
  key.startsWith(tryKey('')) ? key.slice(tryKey('').length) : null;

/** The conversation as the caller may reach it: a plugin only its own, else 404. */
const reachableChat = async (client: Db, agentId: string, key: string) => {
  await agentOrThrow(client, agentId);

  const chat = await chatOf(client, agentId, key);
  const who = caller();

  if (who.type === 'plugin' && chat?.plugin !== who.plugin) throw notFound('Agent conversation');

  return chat;
};

/**
 * The conversations whose runs the caller reads: the one `key` names, else a member's own Try it
 * and the agent's newest conversations, a plugin only its own.
 */
export const conversationsOf = async (client: Db, agentId: string, key: string | undefined) => {
  if (key) {
    const chat = await reachableChat(client, agentId, key);

    return [{ key, plugin: chat?.plugin ?? null, customerId: chat?.customerId ?? null }];
  }

  await agentOrThrow(client, agentId);

  const who = caller();

  const chats = await client
    .select({ key: agentChats.key, plugin: agentChats.plugin, customerId: agentChats.customerId })
    .from(agentChats)
    .where(
      and(
        eq(agentChats.agentId, agentId),
        who.type === 'plugin' ? eq(agentChats.plugin, who.plugin) : undefined,
      ),
    )
    .orderBy(desc(agentChats.createdAt))
    .limit(AGENT_RUNS_MAX);

  const own =
    who.type === 'user' ? [{ key: tryKey(who.userId), plugin: null, customerId: null }] : [];

  return [...own, ...chats].slice(0, AGENT_RUNS_MAX);
};

/** Forgets what the agent said in one conversation (`removeConversation`), keeping its chat. */
export const restartConversation = async (client: Db, agentId: string, key: string) => {
  await reachableChat(client, agentId, key);
  await removeConversation(client, agentNamed(madeAgentName(agentId)), {
    orgId: requestOrgId(),
    key,
  });

  await recordAudit(client, {
    action: 'agent.conversation_restarted',
    targetType: 'agent',
    targetId: agentId,
    targetLabel: key,
  });

  return { ok: true as const };
};
