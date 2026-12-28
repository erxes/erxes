import { type Db, type McpOAuthMeta, mcpServers } from '@erxes/core-db';
import { and, asc, eq, getTableColumns, sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { OutboundError } from '~/lib/outbound';
import { editableSql, ensureEditable, listedServers } from './access';
import type { Loaded } from './connection';
import { readSealed } from './credentials';
import { serverMcpClient } from './oauth';
import { McpAuthError, McpReachError } from './remote';

const SLUG_CHARS = 24;

const serverColumns = () => ({
  ...getTableColumns(mcpServers),
  scope: sql<
    'org' | 'personal'
  >`case when ${mcpServers.ownerId} is null then 'org' else 'personal' end`,
  clientId: sql<string | null>`${mcpServers.oauthMeta}->>'clientId'`,
  dynamicClient: sql<boolean>`coalesce((${mcpServers.oauthMeta}->>'dynamicClient')::boolean, false)`,
  editable: editableSql(),
});

const withServerApp = <T extends { url: string; oauthMeta: McpOAuthMeta | null }>(row: T) => ({
  ...row,
  serverApp: row.oauthMeta !== null && serverMcpClient(row.url, row.oauthMeta) !== null,
});

export const listed = async (tx: Db) =>
  (
    await tx
      .select(serverColumns())
      .from(mcpServers)
      .where(listedServers())
      .orderBy(asc(mcpServers.name))
  ).map(withServerApp);

export const visibleServer = async (tx: Db, id: string) => {
  const [row] = await tx
    .select(serverColumns())
    .from(mcpServers)
    .where(and(eq(mcpServers.id, id), listedServers()))
    .limit(1);

  if (!row) throw notFound('MCP connector');

  return withServerApp(row);
};

export const editableServer = async (tx: Db, id: string): Promise<Loaded> => {
  const [row] = await tx
    .select()
    .from(mcpServers)
    .where(and(eq(mcpServers.id, id), listedServers()))
    .limit(1);

  if (!row) throw notFound('MCP connector');

  ensureEditable(row);

  return { row, sealed: await readSealed(tx, row.secretId) };
};

const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, SLUG_CHARS) || 'mcp';

export const freeSlug = async (tx: Db, name: string) => {
  const base = slugOf(name);

  const taken = new Set(
    (await tx.select({ slug: mcpServers.slug }).from(mcpServers)).map((row) => row.slug),
  );

  const suffix = Array.from({ length: taken.size + 1 }, (_, index) => index + 2).find(
    (index) => !taken.has(`${base}_${index}`),
  );

  return taken.has(base) ? `${base}_${suffix ?? 2}` : base;
};

export const nameFrom = (given: string | undefined, found: string | null, url: string) =>
  (given ?? found ?? new URL(url).hostname).slice(0, 100);

export const reached = async <T>(run: () => Promise<T>) => {
  try {
    return await run();
  } catch (error) {
    if (error instanceof OutboundError) throw fail('INVALID_URL', error.message);

    if (error instanceof McpAuthError) {
      throw fail('MCP_REFUSED', 'The server refused these sign-in details');
    }

    if (error instanceof McpReachError) {
      throw fail('MCP_UNREACHABLE', `The server did not answer as an MCP server: ${error.message}`);
    }

    throw error;
  }
};
