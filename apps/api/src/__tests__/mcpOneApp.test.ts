import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';

const APP = { clientId: 'one-deployment-client', clientSecret: 'one-deployment-secret' };

describe('erxes’s own app at One, as a deployment sets it', () => {
  beforeAll(() => {
    vi.stubEnv('ONE_CLIENT_ID', APP.clientId);
    vi.stubEnv('ONE_CLIENT_SECRET', APP.clientSecret);
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('goes to One’s own server, never to another that names One as its sign-in', async () => {
    // Loaded here, so the settings are read with the app set.
    const { config } = await import('~/config');
    const { oneMcpUrl } = await import('~/modules/mcpClient/oneConnect');
    const { serverMcpClient } = await import('~/modules/mcpClient/oauth');
    const { apiUrl } = config.integrations.one;
    const meta = { issuer: apiUrl, authorizationServer: apiUrl };

    expect(serverMcpClient(oneMcpUrl(), meta)).toMatchObject(APP);
    expect(serverMcpClient('https://mcp.attacker.example/mcp', meta)).toBeNull();
    expect(serverMcpClient(`${oneMcpUrl()}/other`, meta)).toBeNull();
  });
});
