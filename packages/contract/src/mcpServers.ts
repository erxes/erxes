import {
  MCP_AUTH_KINDS,
  MCP_SERVER_STATUSES,
  MCP_TRANSPORTS,
} from '@erxes/core-db/integrationEnums';
import { mcpServers } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate, listOf, readsByPost, ReturnTo } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import { AppFormField, CATALOG_MAX, CatalogApp, McpApp, NewAppConnection } from './mcpApps';
import { IntegrationScope } from './values';

const McpTransport = z.enum(MCP_TRANSPORTS);

const McpAuthKind = z.enum(MCP_AUTH_KINDS);

export type McpAuthKind = z.infer<typeof McpAuthKind>;

/** How a server the member adds by address signs in; `vault` is for apps only. */
const ServerAuthKind = McpAuthKind.exclude(['vault']);

const McpServerStatus = z.enum(MCP_SERVER_STATUSES);

export const ApiKeyMcpServers = z.array(Id).max(50);

export const McpTool = z.object({
  name: z.string(),
  title: z.string().optional(),
  description: z.string().optional(),
  inputSchema: z.record(z.string(), z.unknown()),
  readOnly: z.boolean(),
});

export type McpTool = z.infer<typeof McpTool>;

export const McpServer = createSelectSchema(mcpServers, {
  id: Id,
  transport: McpTransport,
  auth: McpAuthKind,
  status: McpServerStatus,
  tools: z.array(McpTool),
  apps: z.array(McpApp),
  toolsSyncedAt: isoDate,
  createdAt: isoDate,
  updatedAt: isoDate,
})
  .pick({
    id: true,
    name: true,
    slug: true,
    url: true,
    transport: true,
    auth: true,
    status: true,
    ownerId: true,
    tools: true,
    apps: true,
    toolsSyncedAt: true,
    lastError: true,
    iconUrl: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    scope: IntegrationScope,
    clientId: z.string().nullable(),
    dynamicClient: z.boolean(),
    serverApp: z.boolean(),
    editable: z.boolean(),
  });

export type McpServer = z.infer<typeof McpServer>;

export const ServerUrl = z
  .url({ protocol: /^https?$/ })
  .trim()
  .max(2000);

const Header = z.object({
  name: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/, 'a header name'),
  value: z.string().max(4000),
});

const Credentials = z.object({
  bearerToken: z.string().trim().min(1).max(8000).optional(),
  headers: z.array(Header).max(20).optional(),
  clientId: z.string().trim().min(1).max(500).optional(),
  clientSecret: z.string().trim().min(1).max(2000).optional(),
});

export const McpProbe = z.object({
  url: z.string(),
  auth: ServerAuthKind,
  authMethods: z.array(ServerAuthKind).min(1),
  serverName: z.string().nullable(),
  iconUrl: z.string().nullable(),
  tools: z.array(McpTool),
  oauth: z
    .object({
      issuer: z.string().nullable(),
      dynamicRegistration: z.boolean(),
      ready: z.boolean(),
      refused: z.string().nullable(),
      serverApp: z.boolean(),
      scopes: z.array(z.string()),
    })
    .nullable(),
  callbackUrl: z.string(),
});

export type McpProbe = z.infer<typeof McpProbe>;

export const NewMcpServer = Credentials.extend({
  url: ServerUrl,
  name: z.string().trim().min(1).max(100).optional(),
  scope: IntegrationScope.default('personal'),
  auth: ServerAuthKind,
});

export type NewMcpServer = z.infer<typeof NewMcpServer>;

export const McpServerChanges = Credentials.extend({
  id: Id,
  name: z.string().trim().min(1).max(100).optional(),
  url: ServerUrl.optional(),
  auth: ServerAuthKind.optional(),
  enabled: z.boolean().optional(),
});

export type McpServerChanges = z.infer<typeof McpServerChanges>;

/** What connecting an app needs next: answers, a sign-in in the member's browser, or nothing. */
const AppConnectStep = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('form'),
    app: CatalogApp,
    description: z.string(),
    isOAuth: z.boolean(),
    fields: z.array(AppFormField),
  }),
  z.object({
    kind: z.literal('oauth'),
    app: CatalogApp,
    url: z.string(),
    ticket: z.string(),
  }),
  z.object({ kind: z.literal('connected'), server: McpServer }),
]);

export type AppConnectStep = z.infer<typeof AppConnectStep>;

const AppConnectResult = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending') }),
  z.object({ status: z.literal('failed'), error: z.string() }),
  z.object({ status: z.literal('connected'), server: McpServer }),
]);

const { INVALID_URL, INVALID_LINK, MCP_UNREACHABLE, MCP_REFUSED, NOT_SET_UP, LIMIT_EXCEEDED } =
  ERRORS;

const base = oc.errors({
  ...COMMON_ERRORS,
  INVALID_URL,
  INVALID_LINK,
  MCP_UNREACHABLE,
  MCP_REFUSED,
  NOT_SET_UP,
  LIMIT_EXCEEDED,
});

export const mcpServersContract = {
  probeMcpServer: base
    .route({
      method: 'POST',
      path: '/mcp-servers/probe',
      summary: 'Check an MCP server',
      description:
        "How the remote MCP server at `url` signs in (none, OAuth, or a token) and, when it is open, its tools. For OAuth it registers erxes with the server once and keeps that app: `oauth.ready` says whether sign-in works without the organisation's own app, `oauth.refused` why the server turned erxes away. 400 INVALID_URL for a private, non-https or erxes address, 502 MCP_UNREACHABLE when it does not answer as an MCP server, 429 TOO_MANY_REQUESTS past 30 checks a minute",
      spec: readsByPost,
    })
    .input(z.object({ url: ServerUrl }))
    .output(McpProbe),
  mcpServers: base
    .route({
      method: 'GET',
      path: '/mcp-servers',
      summary: 'List MCP connectors',
      description:
        "The organisation's MCP connectors and the member's own, with their cached tools. A connected app such as Gmail is a connector with transport `vault`, named in `apps`. `appsEnabled` says whether this server connects apps; `popularApps` are the first to offer",
    })
    .input(z.object({}).optional())
    .output(
      listOf(McpServer).extend({ appsEnabled: z.boolean(), popularApps: z.array(CatalogApp) }),
    ),
  mcpApps: base
    .route({
      method: 'GET',
      path: '/mcp-apps',
      summary: 'List connectable apps',
      description:
        'Every app the assistant can use once a member connects it with `startAppConnect`, by category; none while this server has no apps set up',
    })
    .input(z.object({}).optional())
    .output(z.object({ data: z.array(CatalogApp).max(CATALOG_MAX) })),
  startAppConnect: base
    .route({
      method: 'POST',
      path: '/mcp-apps/connect',
      summary: 'Connect an app',
      description:
        "Connects an app for the member (`personal`) or the organisation (`org`, assistant.manage). `form`: call again with `formData`, the answers to `fields`. `oauth`: open `url` in the member's browser and call `completeAppConnect` with `ticket` until it is no longer pending. `connected`: done. With `reconnectId` that connector is signed in again in place; without it each connection adds a connector. 404 NOT_FOUND when `reconnectId` is not a connector of this app and scope, 409 NOT_SET_UP when this server has no apps, 400 MCP_REFUSED when the app refuses the answers, 502 MCP_UNREACHABLE when it can't connect now, 400 LIMIT_EXCEEDED past 20 organisation or 10 personal connectors",
    })
    .input(NewAppConnection)
    .output(AppConnectStep),
  completeAppConnect: base
    .route({
      method: 'POST',
      path: '/mcp-apps/complete',
      summary: 'Finish connecting an app',
      description:
        'Whether the sign-in `startAppConnect` began is done, and saves its connector once it is: calling again answers with the same one. 400 INVALID_LINK for a ticket past its 10 minutes or of another member or organisation, 404 NOT_FOUND when the connector to reconnect was removed meanwhile',
    })
    .input(z.object({ ticket: z.string().min(1).max(4000) }))
    .output(AppConnectResult),
  mcpServer: base
    .route({
      method: 'GET',
      path: '/mcp-servers/{id}',
      summary: 'Get an MCP connector',
      description: 'One connector the member reaches',
    })
    .input(z.object({ id: Id }))
    .output(McpServer),
  addMcpServer: base
    .route({
      method: 'POST',
      path: '/mcp-servers',
      successStatus: 201,
      summary: 'Add an MCP connector',
      description:
        'Connects a remote MCP server for the member (`personal`) or the organisation (`org`, assistant.manage). A token or headers are checked live and kept in the vault; an OAuth server is saved needing sign-in, then `authorize` starts it. 400 MCP_REFUSED when the server refuses the credentials, 502 MCP_UNREACHABLE when it does not answer, 400 LIMIT_EXCEEDED past 20 organisation or 10 personal connectors',
    })
    .input(NewMcpServer)
    .output(McpServer),
  updateMcpServer: base
    .route({
      method: 'PATCH',
      path: '/mcp-servers/{id}',
      summary: 'Change an MCP connector',
      description:
        'Rename, turn on or off, or replace its address or credentials; a new address or credentials are checked live. An app has neither: 400 INVALID_INPUT. 400 MCP_REFUSED, 502 MCP_UNREACHABLE as for create',
    })
    .input(McpServerChanges)
    .output(McpServer),
  removeMcpServer: base
    .route({
      method: 'DELETE',
      path: '/mcp-servers/{id}',
      summary: 'Remove an MCP connector',
      description: 'Removes the connector and its credentials; AI employees lose its tools',
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
  syncMcpServer: base
    .route({
      method: 'POST',
      path: '/mcp-servers/{id}/sync',
      summary: 'Refresh MCP tools',
      description:
        "Reads the server's tool list again, or checks that an app is still signed in: `needs_auth` when it isn't. 409 NOT_SET_UP while an OAuth server needs sign-in",
    })
    .input(z.object({ id: Id }))
    .output(McpServer),
  authorizeMcpServer: base
    .route({
      method: 'POST',
      path: '/mcp-servers/{id}/authorize',
      summary: 'Start an MCP sign-in',
      description:
        'Where to send the member to sign in to an OAuth MCP server; it sends them back to the callback, which saves the tokens, then to `returnTo` or Settings. Registers erxes with the server first when it allows that. 409 NOT_SET_UP when the server needs a client id and has none',
    })
    .input(z.object({ id: Id, returnTo: ReturnTo.optional() }))
    .output(z.object({ url: z.string() })),
};
