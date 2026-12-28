import { type AgentSettings, type NewAgent } from '@erxes/core-contract';
import {
  agentChats,
  agents,
  apiKeys,
  assistantThreads,
  type Db,
  newId,
  portals,
  requestOrgId,
  users,
  withOrg,
} from '@erxes/core-db';
import { desc, eq, getTableColumns, sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { findUser } from '~/modules/users/userRows';
import { assertAssignable, assertNotAbove } from '~/modules/roles/roles.service';
import { wholeList } from '~/lib/keyset';
import { lockOrganization } from '~/lib/locks';
import { oneRow } from '~/lib/rows';
import { agentKey, createApiKey, sessionMember } from '~/modules/apiKeys/apiKeys.service';
import { connectedProviders } from '~/modules/assistant/connectedProviders';
import { chosenModel, resolveGatewayModel } from '~/modules/assistant/connections.service';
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
import { pickAvatar } from './avatar';
import { threadConversations } from '~/modules/assistant/appearance.service';
import { evictConversations } from './host';
import { onTeam, usedThisMonth } from './usage';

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
      inTeam: onTeam,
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
  role = 'member',
) => {
  if (agent.userId) {
    const current = await findUser(client, agent.userId, true);

    if (inTeam === (current.status === 'active')) return;

    if (inTeam) await assertAssignable(client, current.role);
    else await assertNotAbove(client, current.role);

    await client
      .update(users)
      .set({ status: inTeam ? 'active' : 'disabled', updatedAt: sql`now()` })
      .where(eq(users.id, agent.userId));

    return;
  }

  if (!inTeam) return;

  await assertAssignable(client, role);

  const userId = newId();

  await client.insert(users).values({
    id: userId,
    ...nameOf(agent.name),
    canSignIn: false,
    role,
    status: 'active',
    kind: 'agent',
  });
  await client.update(agents).set({ userId }).where(eq(agents.id, agent.id));
};

/** A provider it runs on is connected for the organisation, and a portal it serves is the organisation's. */
const checkSettings = async (
  client: Db,
  { provider, portalId }: Partial<Pick<AgentSettings, 'provider' | 'portalId'>>,
  runsOn: Pick<AgentSettings, 'provider' | 'model'>,
) => {
  if (
    provider &&
    !(await connectedProviders(client, { scope: 'org' })).some(
      (entry) => entry.provider === provider,
    )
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

/** The key an agent talks to customers with. The secret is discarded. */
const customerKey = async (client: Db, { name, access }: Pick<NewAgent, 'name' | 'access'>) => {
  const { apiKey } = await createApiKey(
    client,
    {
      kind: 'regular',
      name: `Agent: ${name}`,
      ...(access ?? {
        areas: {},
        actions: {},
        pluginAccess: {},
        integrations: [],
        mcpServers: [],
      }),
      ownRecords: false,
      unitIds: [],
      tagIds: [],
      allowedIps: [],
      lifetimeDays: null,
    },
    { forAgent: true },
  );

  return apiKey.id;
};

export const createAgent = async (client: Db, input: NewAgent) => {
  const me = sessionMember();

  refuseModelChoice({ provider: input.provider, model: input.model });
  await checkSettings(client, input, input);

  // Take the team lock before any insert or audit entry, as other team writes do.
  if (input.inTeam) await lockOrganization(client);

  // Team work goes by the employee's role, so only customer-facing agents need a key.
  const keyId = input.inTeam && !input.portalId ? null : await customerKey(client, input);
  const look = await pickAvatar(client);

  const [row] = await client
    .insert(agents)
    .values({
      id: newId(),
      name: input.name,
      template: input.template,
      instructions: input.instructions,
      provider: input.provider,
      model: input.model,
      keyId,
      portalId: input.portalId,
      web: input.web,
      memory: input.memory,
      monthlyTokenLimit: input.monthlyTokenLimit,
      avatarBody: input.avatarBody ?? look.avatarBody,
      avatarColor: input.avatarColor ?? look.avatarColor,
      avatarExpression: input.avatarExpression ?? look.avatarExpression,
      createdBy: me.userId,
    })
    .returning();

  const agent = oneRow(row ? [row] : []);

  await placeInTeam(client, agent, input.inTeam, input.role);

  await recordAudit(client, {
    action: 'agent.created',
    targetType: 'agent',
    targetId: agent.id,
    targetLabel: agent.name,
    ...(input.inTeam && { metadata: { role: input.role } }),
  });

  return shownAgent(await agentOrThrow(client, agent.id));
};

export const updateAgent = async (client: Db, id: string, input: Partial<AgentSettings>) => {
  refuseModelChoice({ provider: input.provider, model: input.model });

  const { inTeam, ...settings } = input;

  if (inTeam !== undefined) await lockOrganization(client);

  const before = await agentOrThrow(client, id);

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

  // An employee hired for the team alone has no key until it serves a portal's customers.
  if (agent.portalId && agent.portalId !== before.portalId && !agent.keyId) {
    const keyId = await customerKey(client, agent);

    await client.update(agents).set({ keyId }).where(eq(agents.id, id));
  }

  if (settings.name && settings.name !== before.name) {
    if (before.keyId)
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

  if (settings.memory !== undefined && settings.memory !== before.memory) {
    const actingAs = before.userId
      ? await threadConversations(client, eq(assistantThreads.actsAs, before.userId))
      : [];

    await evictConversations(client, requestOrgId(), [`${madeAgentName(id)}:`, ...actingAs]);
  }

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
  await lockOrganization(client);
  const row = await agentOrThrow(client, id);

  await placeInTeam(client, row, false);

  await client.delete(agents).where(eq(agents.id, id));

  if (row.keyId) await client.delete(apiKeys).where(eq(apiKeys.id, row.keyId));

  await recordAudit(client, {
    action: 'agent.removed',
    targetType: 'agent',
    targetId: id,
    targetLabel: row.name,
  });

  return { ok: true as const };
};

/** One agent for its page: its key, the model it runs on now, and the plugins that send to it. */
export const agentDetails = async (id: string) => {
  const { agent, key, chosen, senders } = await withOrg(requestOrgId(), async (client) => {
    const row = await agentOrThrow(client, id);

    return {
      agent: row,
      key: row.keyId ? await agentKey(client, row.keyId) : null,
      chosen: await chosenModel(client, {
        provider: row.provider ?? undefined,
        model: row.model ?? undefined,
        scope: 'org',
      }),
      senders: await client
        .selectDistinct({ plugin: agentChats.plugin })
        .from(agentChats)
        .where(eq(agentChats.agentId, id)),
    };
  });

  const { connection } = chosen;

  const model =
    connection?.key && chosen.model
      ? await resolveGatewayModel(connection.key, chosen.model)
      : chosen.model;

  return {
    ...shownAgent(agent),
    key,
    runsOn:
      connection && model
        ? { provider: shownProvider(connection.provider), model: shownModel(model) }
        : null,
    plugins: senders.map((sender) => sender.plugin),
  };
};
