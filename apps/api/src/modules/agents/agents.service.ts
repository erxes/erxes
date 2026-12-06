import { AGENT_RUNS_MAX, type AgentSettings, type NewAgent } from '@erxes/core-contract';
import {
  agentChats,
  agents,
  apiKeys,
  caller,
  type Db,
  newId,
  portals,
  requestOrgId,
  users,
  withOrg,
} from '@erxes/core-db';
import { and, desc, eq, getTableColumns, sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { wholeList } from '~/lib/keyset';
import { oneRow } from '~/lib/rows';
import { agentKey, createApiKey, sessionMember } from '~/modules/apiKeys/apiKeys.service';
import { connectedProviders } from '~/modules/assistant/connectedProviders';
import { chosenModel } from '~/modules/assistant/connections.service';
import {
  isModelSelectionLocked,
  refuseModelChoice,
  shownModel,
  shownProvider,
} from '~/modules/assistant/locked';
import { defaultModelOf, offers, providerLabel } from '~/modules/assistant/providers';
import { logger } from '~/logger';
import { recordAudit } from '~/modules/audit/audit.service';
import { publishCoreEvents } from '~/modules/events/events.service';
import { splitFullName } from '~/modules/users/userProfile';
import { madeAgentName } from './agent';
import { agentNamed, removeAgent as removeConversation } from './host';
import { usedThisMonth } from './usage';

const log = logger.child({ component: 'agents' });

/** `core.agent.finished` or `failed`, which only the payload's plugin receives (pluginEvents). */
export const notifyRun = (orgId: string, type: string, payload: Record<string, unknown>) =>
  withOrg(orgId, (client) => publishCoreEvents(client, { type, payload })).catch((error: unknown) =>
    log.warn({ err: error, type }, 'agents: could not publish a run event'),
  );

const withTeam = (client: Db) =>
  client
    .select({
      ...getTableColumns(agents),
      inTeam: sql<boolean>`coalesce(${users.status} = 'active', false)`,
      usedThisMonth,
    })
    .from(agents)
    .leftJoin(users, eq(users.id, agents.userId));

const shownAgent = <T extends { provider: string | null; model: string | null }>(row: T): T =>
  isModelSelectionLocked() ? { ...row, provider: null, model: null } : row;

export const listAgents = async (client: Db) => ({
  data: (
    await wholeList((limit) => withTeam(client).orderBy(desc(agents.createdAt)).limit(limit))
  ).map(shownAgent),
});

export const agentOrThrow = async (client: Db, id: string) => {
  const [row] = await withTeam(client).where(eq(agents.id, id)).limit(1);

  if (!row) throw notFound('Agent');

  return row;
};

const nameOf = (name: string) => ({ ...splitFullName(name), fullName: name });

const placeInTeam = async (
  client: Db,
  agent: { id: string; name: string; userId: string | null },
  inTeam: boolean,
) => {
  if (agent.userId) {
    await client
      .update(users)
      .set({ status: inTeam ? 'active' : 'disabled', updatedAt: sql`now()` })
      .where(eq(users.id, agent.userId));

    return;
  }

  if (!inTeam) return;

  const userId = newId();

  await client.insert(users).values({
    id: userId,
    ...nameOf(agent.name),
    canSignIn: false,
    role: 'member',
    status: 'active',
    kind: 'agent',
  });
  await client.update(agents).set({ userId }).where(eq(agents.id, agent.id));
};

/** A provider it runs on is connected in Integrations, and a portal it serves is the organisation's. */
const checkSettings = async (
  client: Db,
  { provider, portalId }: Partial<Pick<AgentSettings, 'provider' | 'portalId'>>,
  runsOn: Pick<AgentSettings, 'provider' | 'model'>,
) => {
  if (
    provider &&
    !(await connectedProviders(client)).some((entry) => entry.provider === provider)
  ) {
    throw notFound('Connection');
  }

  if (
    runsOn.provider &&
    offers(runsOn.provider) &&
    !runsOn.model?.trim() &&
    !defaultModelOf(runsOn.provider)
  ) {
    const message = `Pick a ${providerLabel(runsOn.provider)} model`;

    throw fail('INVALID_INPUT', message, { issues: [{ path: ['model'], message }] });
  }

  if (portalId) {
    const [portal] = await client
      .select({ id: portals.id })
      .from(portals)
      .where(eq(portals.id, portalId))
      .limit(1);

    if (!portal) throw notFound('Portal');
  }
};

/**
 * Makes an agent and its API key: a regular key in the maker's name, its secret thrown away,
 * so the agent never holds more than the maker could give.
 */
export const createAgent = async (client: Db, input: NewAgent) => {
  const me = sessionMember();

  refuseModelChoice({ provider: input.provider, model: input.model });

  await checkSettings(client, input, input);

  const { apiKey } = await createApiKey(
    client,
    {
      kind: 'regular',
      name: `Agent: ${input.name}`,
      ...input.access,
      ownRecords: false,
      unitIds: [],
      tagIds: [],
      allowedIps: [],
      lifetimeDays: null,
    },
    { forAgent: true },
  );

  const [row] = await client
    .insert(agents)
    .values({
      id: newId(),
      name: input.name,
      template: input.template,
      instructions: input.instructions,
      provider: input.provider,
      model: input.model,
      keyId: apiKey.id,
      portalId: input.portalId,
      web: input.web,
      memory: input.memory,
      monthlyTokenLimit: input.monthlyTokenLimit,
      createdBy: me.userId,
    })
    .returning();

  const agent = oneRow(row ? [row] : []);

  await placeInTeam(client, agent, input.inTeam);

  await recordAudit(client, {
    action: 'agent.created',
    targetType: 'agent',
    targetId: agent.id,
    targetLabel: agent.name,
  });

  return shownAgent(await agentOrThrow(client, agent.id));
};

export const updateAgent = async (client: Db, id: string, input: Partial<AgentSettings>) => {
  refuseModelChoice({ provider: input.provider, model: input.model });

  const before = await agentOrThrow(client, id);
  const { inTeam, ...settings } = input;

  const keepsUnoffered =
    before.provider !== null && settings.provider === before.provider && !offers(before.provider);

  await checkSettings(client, keepsUnoffered ? { ...settings, provider: undefined } : settings, {
    provider: settings.provider === undefined ? before.provider : settings.provider,
    model: settings.model === undefined ? before.model : settings.model,
  });

  const [row] = await client
    .update(agents)
    .set({ ...settings, updatedAt: sql`now()` })
    .where(eq(agents.id, id))
    .returning();

  const agent = oneRow(row ? [row] : []);

  if (settings.name && settings.name !== before.name) {
    await client
      .update(apiKeys)
      .set({ name: `Agent: ${settings.name}` })
      .where(eq(apiKeys.id, before.keyId));

    if (before.userId)
      await client
        .update(users)
        .set({ ...nameOf(settings.name), updatedAt: sql`now()` })
        .where(eq(users.id, before.userId));
  }

  if (inTeam !== undefined) await placeInTeam(client, agent, inTeam);

  await recordAudit(client, {
    action: 'agent.updated',
    targetType: 'agent',
    targetId: id,
    targetLabel: agent.name,
  });

  return shownAgent(await agentOrThrow(client, id));
};

/** Deletes the agent with its key and conversations' records; its stored chats stay until they expire. */
export const removeAgent = async (client: Db, id: string) => {
  const row = await agentOrThrow(client, id);

  await placeInTeam(client, row, false);

  await client.delete(apiKeys).where(eq(apiKeys.id, row.keyId));

  await recordAudit(client, {
    action: 'agent.removed',
    targetType: 'agent',
    targetId: id,
    targetLabel: row.name,
  });

  return { ok: true as const };
};

/**
 * Fixes a conversation's plugin and customer on its first message, and refuses another plugin
 * or customer after that.
 */
export const openChat = async (
  client: Db,
  input: Pick<typeof agentChats.$inferSelect, 'agentId' | 'key' | 'customerId'>,
) => {
  const { plugin } = caller('plugin');

  await client
    .insert(agentChats)
    .values({ agentId: input.agentId, key: input.key, plugin, customerId: input.customerId })
    .onConflictDoNothing();

  const [chat] = await client
    .select()
    .from(agentChats)
    .where(and(eq(agentChats.agentId, input.agentId), eq(agentChats.key, input.key)))
    .limit(1);

  if (!chat || chat.plugin !== plugin) throw notFound('Agent conversation');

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

/** One agent for its page: its key, the model it runs on now, and the plugins that send to it. */
export const agentDetails = async (client: Db, id: string) => {
  const agent = await agentOrThrow(client, id);

  const { connection, model } = await chosenModel(client, {
    provider: agent.provider ?? undefined,
    model: agent.model ?? undefined,
  });

  const senders = await client
    .selectDistinct({ plugin: agentChats.plugin })
    .from(agentChats)
    .where(eq(agentChats.agentId, id));

  return {
    ...shownAgent(agent),
    key: await agentKey(client, agent.keyId),
    runsOn:
      connection && model
        ? { provider: shownProvider(connection.provider), model: shownModel(model) }
        : null,
    plugins: senders.map((sender) => sender.plugin),
  };
};

/** A member's own conversation with an agent from its page. */
export const tryKey = (userId: string) => `try-${userId}`;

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
