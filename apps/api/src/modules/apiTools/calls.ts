import type { ModelRef } from '@earendil-works/pi-durable';
import { type Caller, enterScope, system, withOrg } from '@erxes/core-db';
import { call, getRouter, isProcedure } from '@orpc/server';
import { z } from 'zod';
import { can, decideKeyCall, memberMayCall } from '~/http/access';
import { lackingMessage } from '~/http/errors';
import type { UsedByNow } from '~/modules/agents/agent';
import type { AgentFilesOfThread } from '~/modules/agents/workspace/agentFileIndex';
import { INTEGRATIONS } from '~/modules/integrations/registry';
import { type McpProcedure, mcpProcedures, runMcpTool } from '~/modules/mcpClient/mcpTools';
import { decidePluginKey } from '~/http/keyRules';
import { coreRouter } from '~/router';
import { type ApiProcedure, apiCatalog, needsPerson } from './catalog';
import {
  type IntegrationProcedure,
  integrationProcedures,
  runIntegrationAction,
} from './integrationActions';
import { type PluginProcedure, pluginProcedures } from './pluginDocument';
import { callPluginProcedure, callPluginRoute } from './pluginOperations';
import type { InstalledPlugin } from './plugins';
import {
  answered,
  type CallAnswer,
  Denial,
  describeError,
  type IssuedReference,
  refusal,
} from './results';

export type { Denial } from './results';

type Member = Extract<Caller, { type: 'user' }>;

export interface ToolScope {
  /** Who each call runs as, read again for each: a member, or an agent's key; null once gone. */
  caller: () => Promise<Member | null>;
  orgId: string;
  /**
   * Nobody approves each write, as in the assistant and made agents: what people do themselves
   * (sending, access, security settings) stays out. An MCP client asks its human for each write.
   */
  unattended: boolean;
  plugins: InstalledPlugin[];
  /** Also the connected apps' actions: a member's own connection first, a key's organisation's. */
  apps?: true;
  /** Caller identity recorded for vision OCR usage when reading scanned PDFs. */
  usedBy?: UsedByNow;
  /** Aborts when the run this call belongs to is stopped, so a scan stops being read. */
  stopped?: AbortSignal | undefined;
  /** The model the run this call belongs to is on: it reads a scanned PDF when it takes images. */
  runsOn?: (() => Promise<ModelRef | undefined>) | undefined;
  /** The agent whose files the chat reads with its own workspace's; the assistant's chat. */
  agentFiles?: AgentFilesOfThread | undefined;
  /** Turns the records in a result into references the reader can open; the assistant's chat. */
  references?: (schema: unknown, result: unknown) => Promise<IssuedReference[]>;
  refused?: (denial: Denial) => void;
  /**
   * An agent serving a portal's visitors: the guest routes of the plugins on the portal run with
   * the headers `credentials` gives (a portal token). When the conversation is with a customer
   * (`signedIn`), their own routes run too, as them (their token as well).
   */
  portal?: {
    plugins: string[];
    signedIn: boolean;
    credentials: () => Promise<Record<string, string>>;
    /** The agent has no key: it reaches the portal's routes and no others, and changes something only past `guard`. */
    keyless?: true;
  };
  /**
   * Stands before every call that changes something and makes it with `make`, or doesn't: the
   * owner's rules for a plugin's agent (`~/modules/agents/actionGuard`).
   */
  guard?: ActionGuard;
}

export type ActionGuard = (
  call: { procedure: ApiProcedure; input: Record<string, unknown> },
  make: () => Promise<CallAnswer>,
) => Promise<CallAnswer>;

export const SEARCH_LIMIT = 8;

export const SEARCH_MAX = 20;

export const CallApiInput = z.object({
  procedure: z
    .string()
    .min(3)
    .max(200)
    .describe('The procedure name from searchApi, e.g. "customers.list" or "hr:leave.list"'),
  input: z
    .record(z.string(), z.unknown())
    .optional()
    .describe('One object: path parameters, query and body fields together'),
  title: z
    .string()
    .trim()
    .optional()
    .describe(
      'What this call does, in a few plain words the member reads in the chat, e.g. "Find customers with a .mn email" or "Tag 3 customers VIP". Always give it.',
    ),
});

export type CallApiInput = z.infer<typeof CallApiInput>;

const tokensOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1)
    .map((token) => token.replace(/(ies|s)$/, (end) => (end === 'ies' ? 'y' : '')));

const stemmed = (text: string) => tokensOf(text).join(' ');

const scoreOf = (procedure: ApiProcedure, tokens: string[]) => {
  const name = stemmed(procedure.name);
  const path = stemmed(procedure.path);
  const summary = stemmed(`${procedure.summary} ${procedure.description}`);

  return tokens.reduce((score, token) => {
    const inName = name.includes(token) ? 3 : 0;
    const inPath = path.includes(token) ? 2 : 0;
    const inSummary = summary.includes(token) ? 1 : 0;

    return score + inName + inPath + inSummary;
  }, 0);
};

/**
 * Does the query name every word of the route's own name, without its plugin
 * (`catalog.read` of `ecommerce:catalog.read`)? Such a route ranks above routes that share
 * more words but add their own, like `catalog.products.available`.
 */
const coversName = ({ name }: ApiProcedure, tokens: string[]) => {
  const words = tokensOf(name.slice(name.lastIndexOf(':') + 1));

  return words.length > 0 && words.every((word) => tokens.includes(word));
};

type Entry = ApiProcedure | PluginProcedure | IntegrationProcedure | McpProcedure;

const isPluginEntry = (entry: Entry): entry is PluginProcedure => 'plugin' in entry;

const isAppEntry = (entry: Entry): entry is IntegrationProcedure => 'integration' in entry;

const isMcpEntry = (entry: Entry): entry is McpProcedure => 'serverId' in entry;

/** The actions of the apps the member has a connection to, read as them. */
const appProcedures = async (scope: ToolScope) => {
  const member = scope.apps ? await scope.caller() : null;

  return member
    ? enterScope(member, scope.orgId, () => withOrg(scope.orgId, integrationProcedures))
    : [];
};

const remoteProcedures = async (scope: ToolScope) => {
  const member = scope.apps ? await scope.caller() : null;

  return member ? enterScope(member, scope.orgId, () => withOrg(scope.orgId, mcpProcedures)) : [];
};

/** The routes of the plugins on the scope's portal: guests', and a signed-in customer's own. */
const portalProcedures = async ({ portal, plugins }: ToolScope) => {
  const onPortal = plugins.filter((plugin) => portal?.plugins.includes(plugin.name));

  if (!portal || !onPortal.length) return [];

  const routes = [
    ...(await pluginProcedures(onPortal, 'portal')),
    ...(await pluginProcedures(onPortal, 'customer')),
  ];

  return portal.signedIn ? routes : routes.filter((route) => !route.signedIn);
};

/** Every route the scope reaches: core's, plugins' member routes, its portal's and its apps'. */
const entriesOf = async (scope: ToolScope): Promise<Entry[]> => [
  ...apiCatalog().values(),
  ...(await pluginProcedures(scope.plugins)),
  ...(await portalProcedures(scope)),
  ...(await appProcedures(scope)),
  ...(await remoteProcedures(scope)),
];

const findEntry = async (scope: ToolScope, name: string) =>
  apiCatalog().get(name) ?? (await entriesOf(scope)).find((entry) => entry.name === name);

/** Kept from every caller (credentials), or from one nobody watches (what people do themselves). */
const withheld = (scope: ToolScope, entry: Entry) =>
  entry.denied || (scope.unattended && needsPerson(entry.name));

/**
 * Would the call get past the caller's role or key rules? A plugin route that names its
 * permissions needs one of them. A key reaches a plugin's routes only when its rules open that
 * plugin, and writes to it only when they open it for writing; the plugin checks the rest. A
 * portal's route that changes nothing needs nothing from the key: it runs with the portal's
 * token, as the website's visitor calls it, never as the key's member.
 */
const mayCall = (member: Member, entry: Entry) => {
  if (isAppEntry(entry)) return !member.key || member.key.integrations.includes(entry.integration);

  if (isMcpEntry(entry)) return !member.key || member.key.mcpServers.includes(entry.serverId);

  if (!isPluginEntry(entry)) {
    return member.key
      ? decideKeyCall({ ...member, key: member.key }, entry.name).allowed
      : memberMayCall(entry.name, member);
  }

  if (entry.audience !== 'member' && !entry.changes) return true;

  const permitted =
    entry.permissions.length === 0 || entry.permissions.some((action) => can(member, action));

  if (!member.key) return permitted;

  return (
    permitted &&
    decidePluginKey(member.key, entry.plugin).allowed &&
    (!entry.changes || member.key.plugins[entry.plugin] === 'write')
  );
};

const isPortalEntry = (entry: Entry): entry is PluginProcedure =>
  isPluginEntry(entry) && entry.audience !== 'member';

/** Whether an agent without a key may reach the route: its portal's own, and changes only when guarded. */
const keylessMayCall = (scope: ToolScope, entry: Entry) =>
  scope.portal?.keyless === true &&
  isPortalEntry(entry) &&
  (!entry.changes || scope.guard !== undefined);

const forbidden = (member: Member, entry: PluginProcedure) => {
  const [permission = entry.plugin] = entry.permissions;

  if (!member.onBehalfOf) {
    return refusal('FORBIDDEN', `Your access does not include this ${entry.plugin} route`);
  }

  const agentAllows = member.onBehalfOf.agentAllows;
  const agentCan = entry.permissions.some((action) => agentAllows.includes(action));

  const lacking = agentCan ? 'member' : 'agent';

  return refusal('FORBIDDEN', lackingMessage(permission, lacking), { permission, lacking });
};

const appOf = (name: string) =>
  INTEGRATIONS.find(
    (integration) =>
      integration.keys &&
      integration.actions?.some((action) => `${integration.key}.${action.key}` === name),
  );

const appForbidden = (member: Member, name: string) => {
  const app = appOf(name);

  if (!app || !member.onBehalfOf) return undefined;

  const opened =
    member.key?.integrations.includes(app.key) ??
    member.onBehalfOf.agentAllows.includes(app.permission);

  if (opened && member.onBehalfOf.memberAllows.includes(app.permission)) return undefined;

  const { permission } = app;

  return opened
    ? refusal('FORBIDDEN', lackingMessage(permission, 'member'), { permission, lacking: 'member' })
    : refusal('FORBIDDEN', `The agent's access doesn't open ${app.name}`, {
        permission,
        lacking: 'agent',
      });
};

export const searchApi = async (scope: ToolScope, query: string, limit = SEARCH_LIMIT) => {
  const tokens = tokensOf(query);
  const member = await scope.caller();

  if (!member && !scope.portal?.keyless) return { procedures: [] };

  const found = (await entriesOf(scope))
    .filter((entry) => !withheld(scope, entry) && (member !== null || isPortalEntry(entry)))
    .map((procedure) => ({
      procedure,
      allowed: member ? mayCall(member, procedure) : keylessMayCall(scope, procedure),
      score: scoreOf(procedure, tokens),
      named: coversName(procedure, tokens),
    }))
    .filter(({ score }) => score > 0)
    .toSorted(
      (a, b) =>
        Number(b.named) - Number(a.named) ||
        b.score - a.score ||
        Number(b.allowed) - Number(a.allowed) ||
        a.procedure.name.localeCompare(b.procedure.name),
    )
    .slice(0, limit)
    .map(({ procedure, allowed }) => ({
      procedure: procedure.name,
      ...(!allowed && { allowed: false }),
      method: procedure.method,
      path: procedure.path,
      summary: procedure.summary,
      description: procedure.description,
      changes: procedure.changes,
      input: procedure.input,
    }));

  return { procedures: found };
};

const withReferences = async (scope: ToolScope, schema: unknown, result: unknown) =>
  answered(result, (await scope.references?.(schema, result)) ?? []);

const runCore = async (scope: ToolScope, name: string, input: Record<string, unknown>) => {
  const path = name.split('.');
  const procedure = getRouter(coreRouter, path);

  if (!isProcedure(procedure)) return refusal('UNKNOWN_PROCEDURE', `No procedure is named ${name}`);

  return call(procedure, input, { context: {}, path }).then(
    (result) => withReferences(scope, procedure['~orpc'].outputSchema, result),
    describeError,
  );
};

/** What `callProcedure` lets through: anything, or only procedures that change nothing. */
export type CallKind = 'any' | 'read';

const heard = <R extends object>(scope: ToolScope, result: R) => {
  const denial = Denial.safeParse(result).data;

  if (denial) scope.refused?.(denial);

  return result;
};

export const callProcedure = async (
  scope: ToolScope,
  name: string,
  input: Record<string, unknown> = {},
  kind: CallKind = 'any',
) => {
  const entry = await findEntry(scope, name);

  if (!entry) {
    const member = await scope.caller();

    return (
      (member && appForbidden(member, name)) ??
      refusal('UNKNOWN_PROCEDURE', `No procedure is named ${name}; use searchApi`)
    );
  }

  if (withheld(scope, entry)) {
    return refusal(
      'DENIED',
      entry.denied
        ? `${name} is not available to agents: sign-in and credentials stay with people`
        : `${name} is not available here: a person does it in erxes`,
    );
  }

  if (kind === 'read' && entry.changes) {
    return refusal('CHANGES_DATA', `${name} changes data; call it as a write`);
  }

  const member = await scope.caller();

  if (!member && !keylessMayCall(scope, entry))
    return refusal('UNAUTHORIZED', 'The member or key this acts as is no longer active');

  // Core checks its own procedures when they run; a plugin's routes are checked here.
  if (member && isPluginEntry(entry) && !mayCall(member, entry))
    return heard(scope, forbidden(member, entry));

  if (member && isMcpEntry(entry) && !mayCall(member, entry)) {
    return refusal('FORBIDDEN', `The agent's access doesn't open ${entry.serverName}`);
  }

  const { portal } = scope;

  const run = (): Promise<CallAnswer> => {
    if (isAppEntry(entry)) return runIntegrationAction(scope.orgId, name, input);

    if (isMcpEntry(entry)) return runMcpTool(scope.orgId, entry, input);

    if (!isPluginEntry(entry)) return runCore(scope, name, input);

    if (entry.audience !== 'member' && portal) {
      return callPluginRoute(entry, input, portal.credentials);
    }

    return callPluginProcedure(scope.orgId, entry, input);
  };

  const make = () => enterScope(member ?? system('portal agent'), scope.orgId, run);

  const result =
    entry.changes && scope.guard
      ? await scope.guard({ procedure: entry, input }, make)
      : await make();

  if (!result.ok) return heard(scope, result);

  return { ...result, changed: entry.changes && !('held' in result) };
};
