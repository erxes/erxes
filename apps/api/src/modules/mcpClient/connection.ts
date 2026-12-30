import { setTimeout as sleep } from 'node:timers/promises';
import { type Db, mcpServers, withOrg } from '@erxes/core-db';
import { type Client, OAuthError, OAuthErrorCode } from '@modelcontextprotocol/client';
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { notFound } from '~/http/errors';
import { workerGate } from '~/lib/workers';
import { logger } from '~/logger';
import {
  authHeaders,
  claimsOf,
  readSealed,
  type Sealed,
  saveSealed,
  type ServerRow,
} from './credentials';
import { REFRESH_TIMEOUT_MS, refreshTokens } from './oauth';
import { McpAuthError, McpReachError, withClient } from './remote';

const log = logger.child({ component: 'mcp-connection' });

/** The one answer that ends a sign-in; after any other its tokens stay and the next call retries. */
const REVOKED: string = OAuthErrorCode.InvalidGrant;

const REFRESH_MARGIN_SECONDS = 60;

/** Outlives the slowest refresh, so a lease that ran out means its server stopped. */
const LEASE_SECONDS = (REFRESH_TIMEOUT_MS / 1000) * 2;

const WAIT_MS = 250;

/** Long enough to take over from a server that stopped while it refreshed. */
const MAX_WAITS = ((LEASE_SECONDS + 5) * 1000) / WAIT_MS;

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

/** When a refresh token stops working, where it says so. */
const refreshEnds = (refreshToken: string) => claimsOf(refreshToken)?.exp ?? Infinity;

/** Whether a sign-in ends within `seconds` unless it is renewed, while it still can be. */
export const endsWithin = ({ refreshToken, expiresAt = Infinity }: Sealed, seconds: number) => {
  if (!refreshToken) return false;

  const now = Date.now() / 1000;
  const ends = refreshEnds(refreshToken);

  // Nothing left to renew with: the access token works until its own end.
  if (ends <= now) return expiresAt < now + REFRESH_MARGIN_SECONDS;

  return Math.min(expiresAt, ends) < now + seconds;
};

/** The credentials another caller renewed meanwhile, the lease to renew them, or neither yet. */
const leaseRefresh = (orgId: string, used: Loaded) =>
  withOrg(orgId, async (tx) => {
    const row = await lockedServer(tx, used.row.id);
    const sealed = await readSealed(tx, row.secretId);

    if (sealed.accessToken !== used.sealed.accessToken) return { renewed: { row, sealed } };

    const { refreshToken } = sealed;

    if (!row.oauthMeta || !refreshToken || refreshEnds(refreshToken) <= Date.now() / 1000) {
      throw new McpAuthError(null);
    }

    const [leased] = await tx
      .update(mcpServers)
      .set({ refreshLeaseUntil: sql`now() + make_interval(secs => ${LEASE_SECONDS})` })
      .where(
        and(
          eq(mcpServers.id, row.id),
          or(isNull(mcpServers.refreshLeaseUntil), lt(mcpServers.refreshLeaseUntil, sql`now()`)),
        ),
      )
      .returning({ until: mcpServers.refreshLeaseUntil });

    return leased
      ? {
          lease: {
            server: { meta: row.oauthMeta, sealed },
            refreshToken,
            until: leased.until,
          },
        }
      : null;
  });

/**
 * Ends the lease unless it ran out and another caller holds a newer one, saving `next` unless a new
 * sign-in replaced the tokens it came from.
 */
const endLease = (
  orgId: string,
  id: string,
  { refreshToken: spent, until }: { refreshToken: string; until: Date | null },
  next: Sealed | null,
) =>
  withOrg(orgId, async (tx): Promise<Loaded> => {
    const row = await lockedServer(tx, id);
    const current = await readSealed(tx, row.secretId);
    const saved = next && current.refreshToken === spent ? next : null;

    if (saved) await saveSealed(tx, saved, row.secretId);

    const isHolder = row.refreshLeaseUntil?.getTime() === until?.getTime();

    if (isHolder || saved) {
      await tx
        .update(mcpServers)
        .set({
          ...(isHolder ? { refreshLeaseUntil: null } : {}),
          ...(saved ? { updatedAt: sql`now()` } : {}),
        })
        .where(eq(mcpServers.id, id));
    }

    return { row, sealed: saved ?? current };
  });

/**
 * Fresh credentials for a server that refused `used`. A refresh token works once, and a second use
 * can end the whole sign-in, so a lease on the row lets one caller of any process spend it; the
 * rest wait for what it saves. No transaction is open while the sign-in service answers.
 */
export const renew = async (orgId: string, used: Loaded, waits = MAX_WAITS): Promise<Loaded> => {
  const { id } = used.row;
  const turn = await leaseRefresh(orgId, used);

  if (turn?.renewed) return turn.renewed;

  if (!turn) {
    if (waits <= 0) throw new McpReachError('Its sign-in is still being renewed; try again');

    await sleep(WAIT_MS);

    return renew(orgId, used, waits - 1);
  }

  const { server, refreshToken } = turn.lease;

  const { next, error } = await refreshTokens(server, refreshToken).then(
    (fresh) => ({ next: fresh, error: null }),
    (failure: unknown) => ({ next: null, error: failure }),
  );

  const current = await endLease(orgId, id, turn.lease, next);

  if (next || current.sealed.refreshToken !== refreshToken) return current;

  if (error instanceof OAuthError && error.code === REVOKED) throw new McpAuthError(null);

  log.warn({ err: error, mcpServerId: id }, 'an MCP sign-in could not be renewed');

  throw new McpReachError('Its sign-in service could not renew the sign-in; try again shortly');
};

/**
 * Asks for a new sign-in after `used` was refused, unless a member turned the connector off or
 * connected its app again meanwhile.
 */
export const markNeedsAuth = (orgId: string, used: Loaded, message: string) =>
  withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({ id: mcpServers.id, secretId: mcpServers.secretId })
      .from(mcpServers)
      .where(and(eq(mcpServers.id, used.row.id), eq(mcpServers.status, 'active')))
      .for('update');

    if (!row) return;

    const { vaultConnectionId } = await readSealed(tx, row.secretId);

    if (vaultConnectionId !== used.sealed.vaultConnectionId) return;

    await tx
      .update(mcpServers)
      .set({ status: 'needs_auth', lastError: message, updatedAt: sql`now()` })
      .where(eq(mcpServers.id, row.id));
  });

export const openServer = <T>({ row, sealed }: Loaded, run: (client: Client) => Promise<T>) =>
  withClient({ url: row.url, headers: authHeaders(row.auth, sealed) }, run);

const CALLS_PER_ORG = 5;

const QUEUE_PER_ORG = 25;

const QUEUE_WAIT_MS = 30_000;

interface OrgGate {
  gate: ReturnType<typeof workerGate>;
  pending: number;
}

const gates = new Map<string, OrgGate>();

const gateFor = (orgId: string) => {
  const existing = gates.get(orgId);

  if (existing) {
    existing.pending += 1;

    return existing;
  }

  const created: OrgGate = { gate: workerGate(CALLS_PER_ORG, QUEUE_PER_ORG), pending: 1 };

  gates.set(orgId, created);

  return created;
};

const releaseGate = (orgId: string, entry: OrgGate) => {
  entry.pending -= 1;

  if (entry.pending <= 0) gates.delete(orgId);
};

/** Runs a call to an outside server while its organisation has few enough of them open, queuing bursts. */
export const held = async <T>(orgId: string, run: () => Promise<T>) => {
  const entry = gateFor(orgId);

  try {
    const slot = await entry.gate.acquire(AbortSignal.timeout(QUEUE_WAIT_MS));

    if (slot !== 'granted') {
      throw new McpReachError('Too many MCP tool calls at once; try again shortly');
    }

    try {
      return await run();
    } finally {
      entry.gate.release();
    }
  } finally {
    releaseGate(orgId, entry);
  }
};

/** Runs a call with a server's credentials, renewed first when due and once when refused. */
const withCredentials = async <T>(
  orgId: string,
  loaded: Loaded,
  run: (current: Loaded) => Promise<T>,
): Promise<T> => {
  const current = endsWithin(loaded.sealed, REFRESH_MARGIN_SECONDS)
    ? await renew(orgId, loaded)
    : loaded;

  try {
    return await run(current);
  } catch (error) {
    if (!(error instanceof McpAuthError) || !current.sealed.refreshToken) throw error;

    return run(await renew(orgId, current));
  }
};

export const withServer = <T>(
  orgId: string,
  loaded: Loaded,
  run: (client: Client) => Promise<T>,
): Promise<T> =>
  held(orgId, () => withCredentials(orgId, loaded, (current) => openServer(current, run)));
