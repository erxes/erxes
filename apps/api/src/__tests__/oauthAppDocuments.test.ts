import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { hashPassword, randomToken, sha256 } from '~/lib/crypto';
import * as outbound from '~/lib/outbound';
import { createOrganization } from '~/modules/organizations/organizations.service';
import { useTestDatabase } from './db';
import { useTestServer } from './support';

const OWNER = { email: 'o@acme.mn', password: 'Owner-pass-1' };
const REDIRECT = 'https://chatgpt.example.com/connector_platform_oauth_redirect';

const chatgptDocument = (address: string, methods: { method: string; supported?: string[] }) => ({
  client_id: address,
  client_uri: 'https://chatgpt.example.com/',
  redirect_uris: [REDIRECT],
  token_endpoint_auth_method: methods.method,
  ...(methods.supported ? { token_endpoint_auth_methods_supported: methods.supported } : {}),
  grant_types: [
    'authorization_code',
    'refresh_token',
    'urn:ietf:params:oauth:grant-type:jwt-bearer',
  ],
  response_types: ['code'],
  client_name: 'ChatGPT',
  token_endpoint_auth_signing_alg: 'RS256',
  jwks_uri: 'https://chatgpt.example.com/oauth/jwks.json',
});

const Refusal = z.object({ error: z.string(), error_description: z.string() });

describe('Apps that name themselves with a metadata document', { timeout: 300_000 }, () => {
  useTestDatabase();

  const server = useTestServer();
  const owner = server.browser();
  const documents = new Map<string, unknown>();

  beforeAll(async () => {
    vi.spyOn(outbound, 'requestOutbound').mockImplementation(async (address) => {
      const document = documents.get(address);

      return {
        status: document ? 200 : 404,
        headers: {},
        body: Buffer.from(JSON.stringify(document ?? {})),
        ms: 1,
      };
    });
    await createOrganization({
      subdomain: 'acme',
      name: 'Acme',
      owner: {
        email: OWNER.email,
        passwordHash: await hashPassword(OWNER.password),
        fullName: 'Owner Bat',
      },
    });
    await owner.api.auth.signIn(OWNER);
  });

  const authorize = (clientId: string, challenge: string) => {
    const url = new URL(server.url('/core/v1/oauth/authorize'));

    for (const [key, value] of Object.entries({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: REDIRECT,
      scope: 'openid email offline_access mcp',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      resource: server.url('/core/v1/mcp'),
      state: 's-1',
    }))
      url.searchParams.set(key, value);

    return fetch(url, { redirect: 'manual', headers: { cookie: owner.cookie() ?? '' } });
  };

  it('signs ChatGPT in, though its document names private_key_jwt before none', async () => {
    const address = 'https://chatgpt.example.com/oauth/client.json';

    documents.set(
      address,
      chatgptDocument(address, {
        method: 'private_key_jwt',
        supported: ['none', 'private_key_jwt'],
      }),
    );

    const verifier = randomToken(32);
    const asked = await authorize(address, sha256(verifier, 'base64url'));
    const consentPage = new URL(asked.headers.get('location') ?? '', server.url('/'));

    expect(consentPage.pathname).toBe('/connect');

    const request = consentPage.searchParams.get('request') ?? '';

    expect(await owner.api.oauthConsent.get({ request })).toMatchObject({
      app: 'ChatGPT',
      address: 'chatgpt.example.com',
    });

    const { redirectTo } = await owner.api.oauthConsent.decide({ request, allow: true });

    const answer = await fetch(server.url('/core/v1/oauth/token'), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: address,
        code: new URL(redirectTo).searchParams.get('code') ?? '',
        redirect_uri: REDIRECT,
        code_verifier: verifier,
        resource: server.url('/core/v1/mcp'),
      }),
    });

    expect(answer.status).toBe(200);
    expect(await answer.json()).toMatchObject({
      token_type: 'Bearer',
      scope: 'mcp offline_access',
    });
  });

  it('says why it refuses an app that cannot sign in with PKCE alone', async () => {
    const address = 'https://jwt-only.example.com/oauth/client.json';

    documents.set(address, chatgptDocument(address, { method: 'private_key_jwt' }));

    const asked = await authorize(address, sha256(randomToken(32), 'base64url'));

    expect(asked.status).toBe(400);
    expect(Refusal.parse(await asked.json())).toEqual({
      error: 'invalid_client',
      error_description:
        'ChatGPT signs in with private_key_jwt; erxes takes apps that sign in with PKCE alone (none)',
    });

    const missing = await authorize('https://gone.example.com/oauth/client.json', 'x'.repeat(43));

    expect(Refusal.parse(await missing.json()).error_description).toBe(
      'https://gone.example.com/oauth/client.json answered 404',
    );
  });
});
