import { type Db, mcpServers, withOrg } from '@erxes/core-db';
import { asc } from 'drizzle-orm';
import { OutboundError } from '~/lib/outbound';
import type { ApiProcedure } from '~/modules/apiTools/catalog';
import { refusal } from '~/modules/apiTools/results';
import { reachableServers } from './access';
import { loadServer, markNeedsAuth, withServer } from './connection';
import { McpAuthError, McpReachError } from './remote';

export interface McpProcedure extends ApiProcedure {
  serverId: string;
  serverName: string;
  tool: string;
}

const reachable = (tx: Db) =>
  tx
    .select({
      id: mcpServers.id,
      name: mcpServers.name,
      slug: mcpServers.slug,
      tools: mcpServers.tools,
    })
    .from(mcpServers)
    .where(reachableServers())
    .orderBy(asc(mcpServers.name));

export const mcpProcedures = async (tx: Db): Promise<McpProcedure[]> =>
  (await reachable(tx)).flatMap((server) =>
    server.tools.map((tool) => ({
      name: `mcp:${server.slug}:${tool.name}`,
      serverId: server.id,
      serverName: server.name,
      tool: tool.name,
      method: 'POST',
      path: '',
      summary: `${server.name}: ${tool.title ?? tool.name}`,
      description: tool.description ?? '',
      input: tool.inputSchema,
      changes: !tool.readOnly,
      denied: false,
    })),
  );

export const connectedMcpLine = async (tx: Db) => {
  const servers = await reachable(tx);

  if (!servers.length) return null;

  const names = servers.map((server) => `${server.name} (${server.tools.length})`).join(', ');

  return `Connected MCP tools: ${names}. Find them with searchApi; they are named mcp:<connector>:<tool>.`;
};

const failed = async (orgId: string, entry: McpProcedure, auth: string, error: unknown) => {
  if (error instanceof McpAuthError) {
    if (auth === 'oauth') {
      await markNeedsAuth(orgId, entry.serverId, error.message);

      return refusal(
        'NEEDS_SIGN_IN',
        `${entry.serverName} needs signing in again: reconnect it in Settings › Assistant › Connectors`,
      );
    }

    return refusal('MCP_REFUSED', `${entry.serverName} refused erxes' credentials`);
  }

  if (error instanceof McpReachError || error instanceof OutboundError) {
    return refusal('MCP_UNREACHABLE', `${entry.serverName} did not answer: ${error.message}`);
  }

  throw error;
};

export const runMcpTool = async (
  orgId: string,
  entry: McpProcedure,
  input: Record<string, unknown>,
) => {
  const loaded = await withOrg(orgId, (tx) => loadServer(tx, entry.serverId));

  if (loaded.row.status !== 'active') {
    return refusal('NOT_ACTIVE', `${entry.serverName} is off or needs signing in`);
  }

  try {
    const result = await withServer(orgId, loaded, (client) =>
      client.callTool({ name: entry.tool, arguments: input }),
    );

    const text = result.content.flatMap((part) => (part.type === 'text' ? [part.text] : []));

    return result.isError
      ? refusal('TOOL_ERROR', `${entry.serverName}: ${text.join('\n').slice(0, 2000)}`)
      : { ok: true as const, result };
  } catch (error) {
    return failed(orgId, entry, loaded.row.auth, error);
  }
};
