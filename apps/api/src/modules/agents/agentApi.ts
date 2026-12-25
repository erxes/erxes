import type { Db } from '@erxes/core-db';
import { apiKeys, portalPlugins, portals, withOrg } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { memberOf } from '~/http/auth';
import { actingFor } from '~/modules/apiKeys/actingFor';
import { keyCaller } from '~/modules/apiKeys/keyCaller';
import { opensSomething } from '~/modules/apiKeys/keyRulesInput';
import type { AgentToolScope } from '~/modules/apiTools/agentTools';
import type { ActionGuard } from '~/modules/apiTools/calls';
import { installedPlugins } from '~/modules/apiTools/plugins';
import { agentCaller } from '~/modules/assistant/teamAgent';
import { agentCustomerToken } from '~/modules/customerAuth/customerSessions';
import { agentPortalToken } from '~/modules/portals/portalKeys';
import type { AgentScope } from './agent';
import type { AgentToolCall } from './tool';

/** Whom an agent acts as when it calls the API, and what stands before its changes. */
export interface AgentAccess {
  /** Names the agent in the portal and customer tokens it acts with. */
  actorId: string;
  keyId: string | null;
  portalId: string | null;
  customerId: string | null;
  employeePreview?: { employeeId: string; memberId: string };
  member?: (call: AgentToolCall) => Promise<string | null>;
  /** Without a key it still reaches its portal's routes; a key that was taken away reaches none. */
  keyless?: boolean;
  guard?: ActionGuard;
}

/** The portal with its plugins, or null once the portal is gone. */
const portalOf = async (client: Db, id: string | null) => {
  const rows = id
    ? await client
        .select({ id: portals.id, plugin: portalPlugins.plugin })
        .from(portals)
        .leftJoin(portalPlugins, eq(portalPlugins.portalId, portals.id))
        .where(eq(portals.id, id))
    : [];

  const [first] = rows;

  return first
    ? { id: first.id, plugins: rows.flatMap((row) => (row.plugin ? [row.plugin] : [])) }
    : null;
};

/** Whether the key opens an area or a plugin: an agent whose key opens none calls no API. */
const keyOpens = async (client: Db, keyId: string | null) => {
  const [key] = keyId
    ? await client
        .select({
          areas: apiKeys.areas,
          pluginAccess: apiKeys.pluginAccess,
          integrations: apiKeys.integrations,
          mcpServers: apiKeys.mcpServers,
        })
        .from(apiKeys)
        .where(eq(apiKeys.id, keyId))
        .limit(1)
    : [];

  return key ? opensSomething(key) : false;
};

/** The key's caller now, or null without a key, or once the key, its maker or the maker's role is gone. */
const keyCallerOf = async (client: Db, keyId: string | null) => {
  const [key] = keyId
    ? await client.select().from(apiKeys).where(eq(apiKeys.id, keyId)).limit(1)
    : [];

  const decided = key ? await keyCaller(client, key, null, { anyAddress: true }) : null;

  return decided && 'caller' in decided ? decided.caller : null;
};

/**
 * The portal's routes for the agent: a guest's with the portal's token alone, and when the
 * conversation is with a customer, theirs too, with their token.
 */
const portalAccess = (
  scope: AgentScope,
  agentId: string,
  portal: { id: string; plugins: string[] },
  customerId: string | null,
) => {
  const who = { orgId: scope.orgId, portalId: portal.id };

  return {
    plugins: portal.plugins,
    signedIn: customerId !== null,
    credentials: async () => ({
      'x-portal-token': await agentPortalToken(scope.orgId, portal.id, agentId),
      ...(customerId
        ? { authorization: `Bearer ${await agentCustomerToken({ ...who, customerId }, agentId)}` }
        : {}),
    }),
  };
};

const runCaller =
  (orgId: string, access: AgentAccess, portal: boolean) => async (call: AgentToolCall) => {
    const preview = access.employeePreview;

    if (preview) return agentCaller(orgId, preview.employeeId, preview.memberId);

    const forUserId = (await access.member?.(call)) ?? null;

    if (forUserId && portal) {
      throw new Error("This conversation serves a portal's customers, so it acts for no member");
    }

    const member = forUserId ? await memberOf(orgId, forUserId) : null;

    if (forUserId && !member) return null;

    return withOrg(orgId, async (client) => {
      const key = await keyCallerOf(client, access.keyId);

      return key && member ? actingFor(client, key, member) : key;
    });
  };

/**
 * The API the agent reaches in the conversation: its key's, and its portal's with one. `tools` is
 * null when it reaches none.
 */
export const agentApi = async (tx: Db, scope: AgentScope, access: AgentAccess) => {
  const portal = await portalOf(tx, access.portalId);
  const customerId = portal ? access.customerId : null;

  const callsApi =
    access.employeePreview !== undefined || portal !== null || (await keyOpens(tx, access.keyId));

  const tools: AgentToolScope | null = callsApi
    ? {
        caller: runCaller(scope.orgId, access, portal !== null),
        orgId: scope.orgId,
        unattended: true,
        plugins: await installedPlugins(tx),
        apps: true,
        ...(access.guard ? { guard: access.guard } : {}),
        ...(portal
          ? {
              portal: {
                ...portalAccess(scope, access.actorId, portal, customerId),
                ...(access.keyless ? { keyless: true as const } : {}),
              },
            }
          : {}),
      }
    : null;

  return { portal, customerId, tools };
};

/** The key's caller now, for a call made outside a run. */
export const callerOfKey = (orgId: string, keyId: string | null) =>
  withOrg(orgId, (client) => keyCallerOf(client, keyId));
