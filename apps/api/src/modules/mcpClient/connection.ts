import { type Db, mcpServers, withOrg } from '@erxes/core-db';
import type { Client } from '@modelcontextprotocol/client';
import { eq, sql } from 'drizzle-orm';
import { notFound } from '~/http/errors';
import { authHeaders, readSealed, type Sealed, saveSealed, type ServerRow } from './credentials';
import { refreshTokens } from './oauth';
import { McpAuthError, McpReachError, withClient } from './remote';

const REFRESH_MARGIN_SECONDS = 60;

export interface Loaded {
  row: ServerRow;
  sealed: Sealed;
}

export const loadServer = async (tx: Db, id: string): Promise<Loaded> => {
  const [row] = await tx.select().from(mcpServers).where(eq(mcpServers.id, id)).limit(1);

  if (!row) throw notFound('MCP connector');

  return { row, sealed: await readSealed(tx, row.secretId) };
};

export const lockedServer = async (tx: Db, id: string) => {
  const [locked] = await tx
    .select()
    .from(mcpServers)
    .where(eq(mcpServers.id, id))
    .limit(1)
    .for('update');

  if (!locked) throw notFound('MCP connector');

  return locked;
};

const due = ({ row, sealed }: Loaded) =>
  row.auth === 'oauth' &&
  Boolean(sealed.refreshToken) &&
  sealed.expiresAt !== undefined &&
  sealed.expiresAt - REFRESH_MARGIN_SECONDS < Date.now() / 1000;

const renew = async (orgId: string, { row, sealed }: Loaded): Promise<Loaded> => {
  const { refreshToken } = sealed;

  if (!row.oauthMeta || !refreshToken) throw new McpAuthError(null);

  const next = await refreshTokens(row.oauthMeta, { ...sealed, refreshToken }).catch(() => {
    throw new McpAuthError(null);
  });

  return withOrg(orgId, async (tx) => {
    const locked = await lockedServer(tx, row.id);
    const current = await readSealed(tx, locked.secretId);

    if (current.refreshToken !== refreshToken) return { row: locked, sealed: current };

    await saveSealed(tx, next, locked.secretId);
    await tx
      .update(mcpServers)
      .set({ updatedAt: sql`now()` })
      .where(eq(mcpServers.id, row.id));

    return { row: locked, sealed: next };
  });
};

export const markNeedsAuth = (orgId: string, id: string, message: string) =>
  withOrg(orgId, (tx) =>
    tx
      .update(mcpServers)
      .set({ status: 'needs_auth', lastError: message, updatedAt: sql`now()` })
      .where(eq(mcpServers.id, id)),
  );

const endpointOf = ({ row, sealed }: Loaded) => ({
  url: row.url,
  headers: authHeaders(row.auth, sealed),
});

const CALLS_PER_ORG = 5;

const inFlight = new Map<string, number>();

const held = async <T>(orgId: string, run: () => Promise<T>) => {
  const calls = inFlight.get(orgId) ?? 0;

  if (calls >= CALLS_PER_ORG) {
    throw new McpReachError('Too many MCP tool calls at once; try again shortly');
  }

  inFlight.set(orgId, calls + 1);

  try {
    return await run();
  } finally {
    const left = (inFlight.get(orgId) ?? 1) - 1;

    if (left > 0) inFlight.set(orgId, left);
    else inFlight.delete(orgId);
  }
};

const reachServer = async <T>(
  orgId: string,
  loaded: Loaded,
  run: (client: Client) => Promise<T>,
): Promise<T> => {
  const current = due(loaded) ? await renew(orgId, loaded) : loaded;

  try {
    return await withClient(endpointOf(current), run);
  } catch (error) {
    const retry = error instanceof McpAuthError && current.row.auth === 'oauth';

    if (!retry || !current.sealed.refreshToken) throw error;

    return withClient(endpointOf(await renew(orgId, current)), run);
  }
};

export const withServer = <T>(
  orgId: string,
  loaded: Loaded,
  run: (client: Client) => Promise<T>,
): Promise<T> => held(orgId, () => reachServer(orgId, loaded, run));
