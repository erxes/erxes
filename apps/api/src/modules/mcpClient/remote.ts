import type { McpTool } from '@erxes/core-db';
import {
  Client,
  type FetchLike,
  LATEST_PROTOCOL_VERSION,
  StreamableHTTPClientTransport,
  type Tool,
} from '@modelcontextprotocol/client';
import { config } from '~/config';
import { fetchOutbound, OutboundError } from '~/lib/outbound';
import { repeatWhile } from '~/lib/sequence';
import { z } from 'zod';

const MAX_TOOLS = 200;

const MAX_PAGES = 10;

const DESCRIPTION_CHARS = 1000;

const INSTRUCTIONS_CHARS = 2000;

const CALL_TIMEOUT_MS = 60_000;

export class McpAuthError extends Error {
  constructor(readonly wwwAuthenticate: string | null) {
    super('The MCP server refused the credentials');
  }
}

export class McpReachError extends Error {}

export interface Endpoint {
  url: string;
  headers: Record<string, string>;
}

const watched = () => {
  const seen: { refused: boolean; wwwAuthenticate: string | null } = {
    refused: false,
    wwwAuthenticate: null,
  };

  const send = fetchOutbound({ timeoutMs: CALL_TIMEOUT_MS });

  const fetch: FetchLike = async (input, init) => {
    const response = await send(input, init);

    if (response.status === 401 || response.status === 403) {
      seen.refused = true;
      seen.wwwAuthenticate = response.headers.get('www-authenticate');
    }

    return response;
  };

  return { seen, fetch };
};

const SUBDOMAIN = '{subdomain}';

const hostOf = (url: string | undefined) => (url ? (URL.parse(url)?.hostname ?? null) : null);

const ownHosts = () => {
  const app = config.app.url;
  const wildcard = app.includes(`${SUBDOMAIN}.`);
  const appHost = hostOf(app.replace(SUBDOMAIN, 'x'));
  const base = wildcard && appHost ? appHost.slice(2) : appHost;

  return {
    exact: [
      base,
      hostOf(config.integrations.oauthCallbackUrl),
      config.saas.enabled ? hostOf(config.saas.platformUrl) : null,
    ].filter((host) => host !== null),
    suffix: wildcard ? base : null,
  };
};

export const isErxesHost = (url: string) => {
  const host = hostOf(url)?.toLowerCase();

  if (!host) return false;

  const own = ownHosts();

  return own.exact.includes(host) || Boolean(own.suffix && host.endsWith(`.${own.suffix}`));
};

const ensureExternal = (url: string) => {
  if (!config.outbound.allowPrivate && isErxesHost(url)) {
    throw new OutboundError('Connect to an external MCP server, not erxes itself');
  }
};

export const withClient = async <T>(endpoint: Endpoint, run: (client: Client) => Promise<T>) => {
  ensureExternal(endpoint.url);

  const { seen, fetch } = watched();
  const client = new Client({ name: 'erxes', version: '1.0.0' });

  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(endpoint.url), {
        fetch,
        requestInit: { headers: endpoint.headers },
      }),
    );

    return await run(client);
  } catch (error) {
    if (seen.refused) throw new McpAuthError(seen.wwwAuthenticate);

    if (error instanceof OutboundError) throw error;

    throw new McpReachError(error instanceof Error ? error.message : String(error));
  } finally {
    await client.close().catch(() => undefined);
  }
};

const toolOf = (tool: Tool): McpTool => ({
  name: tool.name,
  ...(tool.title ? { title: tool.title } : {}),
  ...(tool.description ? { description: tool.description.slice(0, DESCRIPTION_CHARS) } : {}),
  inputSchema: { ...tool.inputSchema },
  readOnly: tool.annotations?.readOnlyHint === true,
});

const listTools = async (client: Client) => {
  const tools: McpTool[] = [];
  let cursor: string | undefined;

  await repeatWhile(MAX_PAGES, async () => {
    const page = await client.listTools(cursor ? { cursor } : undefined);

    tools.push(...page.tools.map(toolOf));
    cursor = page.nextCursor;

    return Boolean(cursor) && tools.length < MAX_TOOLS;
  });

  return tools.slice(0, MAX_TOOLS);
};

const ServerInfo = z.object({
  name: z.string().optional(),
  title: z.string().optional(),
  websiteUrl: z.string().optional(),
  icons: z.array(z.object({ src: z.string(), mimeType: z.string().optional() })).optional(),
});

export type ServerInfo = z.infer<typeof ServerInfo>;

export const serverNameOf = (info: ServerInfo | null) => info?.title ?? info?.name ?? null;

/** What erxes keeps of a server: its tools, how it says to use them, and who it is. */
export const readServer = async (client: Client) => ({
  info: ServerInfo.safeParse(client.getServerVersion()).data ?? null,
  instructions: client.getInstructions()?.trim().slice(0, INSTRUCTIONS_CHARS) || null,
  tools: await listTools(client),
});

const INITIALIZE = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: LATEST_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: 'erxes', version: '1.0.0' },
  },
});

export type Knock =
  | { kind: 'open' }
  | { kind: 'auth'; wwwAuthenticate: string | null }
  | { kind: 'none' };

const knockStreamable = async (url: string): Promise<Knock> => {
  const response = await fetchOutbound({ timeoutMs: 15_000 })(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: INITIALIZE,
  });

  await response.body?.cancel();

  if (response.status === 401 || response.status === 403) {
    return { kind: 'auth', wwwAuthenticate: response.headers.get('www-authenticate') };
  }

  return response.ok ? { kind: 'open' } : { kind: 'none' };
};

const speaksSse = async (url: string) => {
  const controller = new AbortController();

  const response = await fetchOutbound({ timeoutMs: 15_000 })(url, {
    method: 'GET',
    headers: { accept: 'text/event-stream' },
    signal: controller.signal,
  });

  const type = response.headers.get('content-type') ?? '';

  controller.abort();
  await response.body?.cancel().catch(() => undefined);

  return response.ok && type.includes('text/event-stream');
};

const reachError = (error: unknown) => {
  if (error instanceof OutboundError) throw error;

  throw new McpReachError(error instanceof Error ? error.message : String(error));
};

export const knock = async (url: string): Promise<Knock> => {
  ensureExternal(url);

  const streamable = await knockStreamable(url).catch(reachError);

  if (streamable.kind !== 'none') return streamable;

  if (await speaksSse(url).catch(() => false)) {
    throw new McpReachError(
      'it only speaks the retired SSE transport; use its Streamable HTTP address',
    );
  }

  return streamable;
};
