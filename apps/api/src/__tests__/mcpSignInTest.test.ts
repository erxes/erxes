import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { type FakeMcp, fakeMcp, signInMcp } from './fakeMcp';
import { useTwoOrgs } from './support';

describe('MCP connectors: sign-in is tested before it is offered', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let mcp: FakeMcp;

  beforeAll(async () => {
    mcp = await fakeMcp();
  });

  afterAll(() => mcp.close());

  it('offers a token or the member’s own app when the server takes approved apps only', async () => {
    const url = mcp.url('/oauth/mcp');
    const refused = `${new URL(url).host} only lets approved apps sign in`;

    mcp.approvedAppsOnly(true);

    try {
      expect(await t.owner().assistant.probeMcpServer({ url })).toMatchObject({
        auth: 'bearer',
        authMethods: ['oauth', 'bearer'],
        oauth: { ready: false, refused },
      });

      await expect(t.owner().assistant.addMcpServer({ url, auth: 'oauth' })).rejects.toMatchObject({
        status: 400,
        code: 'MCP_REFUSED',
        message: `${refused}: use a token or your own app`,
      });
      expect((await t.owner().assistant.mcpServers({})).data).toEqual([]);

      const own = await t.owner().assistant.addMcpServer({
        url,
        auth: 'oauth',
        clientId: 'own-client',
        clientSecret: 'own-secret',
      });

      expect(own).toMatchObject({ status: 'needs_auth', clientId: 'own-client' });
    } finally {
      mcp.approvedAppsOnly(false);
    }
  });

  it('registers erxes once for the organisation: the test’s app signs its connectors in', async () => {
    const url = mcp.url('/oauth/mcp');
    const before = mcp.seen.registered;

    expect(await t.owner().assistant.probeMcpServer({ url })).toMatchObject({
      auth: 'oauth',
      oauth: { ready: true, refused: null },
    });
    await t.member().assistant.probeMcpServer({ url });

    const org = await t.owner().assistant.addMcpServer({ url, auth: 'oauth', scope: 'org' });
    const mine = await t.member().assistant.addMcpServer({ url, auth: 'oauth' });

    const back = await signInMcp(t, t.owner(), org.id);
    const again = await signInMcp(t, t.member(), mine.id, t.ids.member);

    expect(back.headers.get('location')).toContain(`connected=${org.id}`);
    expect(again.headers.get('location')).toContain(`connected=${mine.id}`);
    expect(await t.member().assistant.mcpServer({ id: mine.id })).toMatchObject({
      status: 'active',
      clientId: 'dcr-client',
    });
    expect(mcp.seen.registered).toBe(before + 1);

    const audit = await t.owner().audit.list({ action: 'mcp_server.app_registered' });

    expect(audit.data).toHaveLength(1);
    expect(audit.data[0]).toMatchObject({ metadata: { clientId: 'dcr-client' } });
  });

  it('says the sign-in failed when the connector moved to another app before it finished', async () => {
    const url = mcp.url('/oauth/mcp');
    const added = await t.owner().assistant.addMcpServer({ url, auth: 'oauth' });

    mcp.whileListingTools(() =>
      t.owner().assistant.updateMcpServer({
        id: added.id,
        clientId: 'own-client',
        clientSecret: 'own-secret',
      }),
    );

    const back = await signInMcp(t, t.owner(), added.id);

    expect(back.headers.get('location')).toContain('error=failed');
    expect(back.headers.get('location')).not.toContain('connected=');
    expect(await t.owner().assistant.mcpServer({ id: added.id })).toMatchObject({
      status: 'needs_auth',
      clientId: 'own-client',
    });
  });

  it('keeps one organisation’s app out of another’s', async () => {
    const url = mcp.url('/oauth/mcp');
    const before = mcp.seen.registered;

    await t.other().assistant.probeMcpServer({ url });

    expect(mcp.seen.registered).toBe(before + 1);
  });
});
