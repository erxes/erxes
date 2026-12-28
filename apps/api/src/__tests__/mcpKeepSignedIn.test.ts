import { mcpServers } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { mcpSignInsSchedule } from '~/modules/mcpClient/keepSignedIn';
import { adminDb, useTestDatabase } from './db';
import { type FakeMcp, fakeMcp, signInMcp } from './fakeMcp';
import { makeDue, settle } from './settle';
import { useTwoOrgs } from './support';

const DAY = 24 * 3600;

const runDaily = () => mcpSignInsSchedule.queues[0]?.run();

/** The lease another server took to renew this sign-in, or, in the past, one it never ended. */
const leaseFor = (id: string, seconds: number) =>
  adminDb()
    .update(mcpServers)
    .set({ refreshLeaseUntil: sql`now() + make_interval(secs => ${seconds})` })
    .where(eq(mcpServers.id, id));

describe('keeping OAuth connectors signed in', { timeout: 60_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let mcp: FakeMcp;

  beforeAll(async () => {
    mcp = await fakeMcp();
  });

  beforeEach(async () => {
    mcp.setLifetime(3600);
    mcp.setRefreshLifetime(null);
    mcp.setRefreshDelay(0);
    mcp.failRefreshWith(null);
    await adminDb().delete(mcpServers);
  });

  afterAll(() => mcp.close());

  const connect = async (api = t.owner()) => {
    const { id } = await api.assistant.addMcpServer({ url: mcp.url('/oauth/mcp'), auth: 'oauth' });

    await signInMcp(t, t.owner(), id);

    return id;
  };

  const statusOf = async (id: string) => (await t.owner().assistant.mcpServer({ id })).status;

  const sync = (id: string) => t.owner().assistant.syncMcpServer({ id });

  /** How many times the sign-in service renewed a sign-in while `run` ran. */
  const renewals = async (run: () => Promise<unknown>) => {
    const before = mcp.seen.refreshed;

    await run();

    return mcp.seen.refreshed - before;
  };

  const daily = () =>
    renewals(async () => {
      await runDaily();
      await settle();
    });

  it('renews an idle sign-in that ends this week, and leaves a longer one alone', async () => {
    mcp.setLifetime(3 * DAY);

    const id = await connect();

    mcp.setLifetime(30 * DAY);

    expect(await daily()).toBe(1);
    expect(await daily()).toBe(0);
    expect(await renewals(() => sync(id))).toBe(0);
    expect(await statusOf(id)).toBe('active');
  });

  it('goes by the refresh token when it ends before the access token', async () => {
    mcp.setLifetime(90 * DAY);
    mcp.setRefreshLifetime(3 * DAY);

    const id = await connect();

    mcp.setRefreshLifetime(-1);

    expect(await daily()).toBe(1);

    // Its new refresh token is already over: the access token still works, so nothing asks for a sign-in.
    expect(await daily()).toBe(0);
    expect((await sync(id)).status).toBe('active');

    mcp.expireTokens();
    await expect(sync(id)).rejects.toMatchObject({ code: 'MCP_REFUSED' });
    expect(await statusOf(id)).toBe('needs_auth');
  });

  it('keeps a sign-in through an outage and renews it on the retry', async () => {
    mcp.setLifetime(DAY);

    const id = await connect();

    mcp.failRefreshWith('server_error');

    expect(await daily()).toBe(0);
    expect(await statusOf(id)).toBe('active');

    mcp.failRefreshWith(null);

    expect(
      await renewals(async () => {
        await makeDue();
        await settle();
      }),
    ).toBe(1);
    expect(await statusOf(id)).toBe('active');
  });

  it('asks for a new sign-in once the grant is revoked', async () => {
    mcp.setLifetime(DAY);

    const id = await connect();

    mcp.revokeRefresh();
    await daily();

    expect(await statusOf(id)).toBe('needs_auth');
  });

  it('leaves a connector off when a member turns it off while its renewal fails', async () => {
    mcp.setLifetime(DAY);

    const id = await connect();
    const asked = mcp.seen.clients.length;

    mcp.revokeRefresh();
    mcp.setRefreshDelay(1000);
    await runDaily();

    const renewing = settle();

    await vi.waitFor(() => expect(mcp.seen.clients).toHaveLength(asked + 1));
    await t.owner().assistant.updateMcpServer({ id, enabled: false });
    await renewing;

    expect(await statusOf(id)).toBe('disabled');
  });

  it('spends a refresh token once when the daily job and calls need it together', async () => {
    mcp.setLifetime(30);

    const id = await connect();

    mcp.setLifetime(30 * DAY);
    mcp.setRefreshDelay(300);

    await runDaily();

    expect(await renewals(() => Promise.all([settle(), sync(id), sync(id), sync(id)]))).toBe(1);
    expect(await statusOf(id)).toBe('active');
  });

  it('waits for another server that is renewing, and takes over from one that stopped', async () => {
    mcp.setLifetime(30);

    const id = await connect();

    mcp.setLifetime(30 * DAY);
    await leaseFor(id, 60);

    const before = mcp.seen.refreshed;
    const waiting = sync(id);

    await sleep(1000);
    expect(mcp.seen.refreshed).toBe(before);

    await leaseFor(id, -1);
    expect((await waiting).status).toBe('active');
    expect(mcp.seen.refreshed).toBe(before + 1);
  });
});
