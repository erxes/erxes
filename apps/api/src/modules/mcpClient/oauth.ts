import { ReturnTo } from '@erxes/core-contract';
import type { Db, McpOAuthMeta } from '@erxes/core-db';
import {
  type AuthorizationServerMetadata,
  discoverOAuthServerInfo,
  exchangeAuthorization,
  extractWWWAuthenticateParams,
  type OAuthTokens,
  refreshAuthorization,
} from '@modelcontextprotocol/client';
import { z } from 'zod';
import { config } from '~/config';
import { coreKey } from '~/lib/coreKey';
import { hmacSha256, randomToken, safeEqual, sha256 } from '~/lib/crypto';
import { fetchOutbound } from '~/lib/outbound';
import { providerLink } from '~/modules/integrations/oauth';
import type { Sealed } from './credentials';
import { oneAppFor } from './oneConnect';

const CALLBACK_PATH = '/core/v1/mcp-servers/oauth/callback';

const STATE_MINUTES = 15;

const fetchFn = fetchOutbound({ timeoutMs: 15_000, maxBytes: 1_000_000 });

/** The longest a refresh may take, from the request to the answer's last byte. */
export const REFRESH_TIMEOUT_MS = 30_000;

const State = z.object({
  orgId: z.string(),
  userId: z.string(),
  serverId: z.string(),
  returnTo: ReturnTo.optional(),
  nonce: z.string(),
  expiresAt: z.number(),
});

export type State = z.infer<typeof State>;

const signed = (body: string) => hmacSha256(coreKey('erxes-mcp-oauth-state-v1'), body, 'base64url');

const verifierOf = (state: State) =>
  hmacSha256(coreKey('erxes-mcp-oauth-pkce-v1'), state.nonce, 'base64url');

export const newState = (fields: Omit<State, 'nonce' | 'expiresAt'>): State => ({
  ...fields,
  nonce: randomToken(24),
  expiresAt: Date.now() + STATE_MINUTES * 60_000,
});

const sealState = (state: State) => {
  const body = Buffer.from(JSON.stringify(state)).toString('base64url');

  return `${body}.${signed(body)}`;
};

export const openState = (token: string) => {
  const [body = '', signature = ''] = token.split('.');

  if (!safeEqual(signature, signed(body))) return null;

  const state = State.safeParse(
    z.json().safeParse(JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))).data,
  );

  return state.success && state.data.expiresAt > Date.now() ? state.data : null;
};

export const callbackUrl = async (tx: Db) => providerLink(tx, CALLBACK_PATH);

const resourceMetadataOf = (wwwAuthenticate: string | null) =>
  wwwAuthenticate
    ? extractWWWAuthenticateParams(
        new Response(null, { status: 401, headers: { 'www-authenticate': wwwAuthenticate } }),
      ).resourceMetadataUrl
    : undefined;

export const discoverOAuth = async (
  url: string,
  wwwAuthenticate: string | null,
): Promise<McpOAuthMeta | null> => {
  const info = await discoverOAuthServerInfo(url, {
    resourceMetadataUrl: resourceMetadataOf(wwwAuthenticate),
    fetchFn,
  }).catch(() => null);

  const metadata = info?.authorizationServerMetadata;

  if (!info || !metadata) return null;

  return {
    issuer: metadata.issuer,
    resource: info.resourceMetadata?.resource ?? null,
    authorizationServer: info.authorizationServerUrl,
    authorizationEndpoint: metadata.authorization_endpoint,
    tokenEndpoint: metadata.token_endpoint,
    registrationEndpoint: metadata.registration_endpoint ?? null,
    tokenAuthMethods: metadata.token_endpoint_auth_methods_supported ?? [],
    scopes: info.resourceMetadata?.scopes_supported ?? metadata.scopes_supported ?? [],
    clientId: null,
    dynamicClient: false,
  };
};

const metadataOf = (meta: McpOAuthMeta): AuthorizationServerMetadata => ({
  issuer: meta.issuer ?? meta.authorizationServer,
  authorization_endpoint: meta.authorizationEndpoint,
  token_endpoint: meta.tokenEndpoint,
  response_types_supported: ['code'],
  code_challenge_methods_supported: ['S256'],
  ...(meta.registrationEndpoint ? { registration_endpoint: meta.registrationEndpoint } : {}),
  ...(meta.tokenAuthMethods.length
    ? { token_endpoint_auth_methods_supported: meta.tokenAuthMethods }
    : {}),
});

const authMethodOf = (meta: McpOAuthMeta) =>
  ['client_secret_basic', 'client_secret_post'].find((method) =>
    meta.tokenAuthMethods.includes(method),
  ) ?? 'none';

const Registered = z.object({
  client_id: z.string().min(1),
  client_secret: z.string().min(1).optional(),
});

const Answer = z.looseObject({
  error: z.string().optional(),
  error_description: z.string().optional(),
});

const refusalOf = (meta: McpOAuthMeta, answer: z.infer<typeof Answer> | undefined) => {
  const host = URL.parse(meta.authorizationServer)?.host ?? meta.authorizationServer;

  if (answer?.error === 'invalid_redirect_uri') return `${host} only lets approved apps sign in`;

  const said = answer?.error_description?.trim().slice(0, 200);

  return said ? `${host} refused the sign-in: ${said}` : `${host} refused the sign-in`;
};

export type Registration = { clientId: string; clientSecret?: string } | { refused: string };

export const registerErxes = async (
  meta: McpOAuthMeta & { registrationEndpoint: string },
  redirectUri: string,
): Promise<Registration> => {
  const response = await fetchFn(meta.registrationEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      client_name: 'erxes',
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: authMethodOf(meta),
      ...(meta.scopes.length ? { scope: meta.scopes.join(' ') } : {}),
    }),
  });

  const answer = Answer.safeParse(z.json().safeParse(await response.json().catch(() => null)).data);
  const client = Registered.safeParse(answer.data);

  if (!response.ok || !client.success) return { refused: refusalOf(meta, answer.data) };

  return { clientId: client.data.client_id, clientSecret: client.data.client_secret };
};

export const authorizationUrl = (
  meta: McpOAuthMeta & { clientId: string },
  redirectUri: string,
  state: State,
  extra: Record<string, string>,
) => {
  const url = new URL(meta.authorizationEndpoint);

  Object.entries({
    response_type: 'code',
    client_id: meta.clientId,
    redirect_uri: redirectUri,
    state: sealState(state),
    code_challenge: sha256(verifierOf(state), 'base64url'),
    code_challenge_method: 'S256',
    ...(meta.scopes.length ? { scope: meta.scopes.join(' ') } : {}),
    ...(meta.resource ? { resource: meta.resource } : {}),
    ...extra,
  }).forEach(([name, value]) => url.searchParams.set(name, value));

  return url.toString();
};

const keysOf = (value: string | null) => {
  if (!value) return [];

  const url = URL.parse(value);

  return url ? [value, value.replace(/\/+$/, ''), url.origin, url.hostname] : [value];
};

/** The OAuth app erxes itself holds for the server at `url`, if any. */
export const serverMcpClient = (
  url: string,
  meta: Pick<McpOAuthMeta, 'issuer' | 'authorizationServer'>,
) =>
  oneAppFor(url, meta) ??
  [meta.authorizationServer, meta.issuer]
    .flatMap(keysOf)
    .map((key) => config.integrations.mcpOAuthApps[key])
    .find((client) => client !== undefined) ??
  null;

interface SignedServer {
  url: string;
  meta: McpOAuthMeta;
  sealed: Sealed;
}

const clientOf = ({ url, meta, sealed }: SignedServer) => {
  const server = serverMcpClient(url, meta);

  if (server) return { client_id: server.clientId, client_secret: server.clientSecret };

  return {
    client_id: meta.clientId ?? '',
    ...(sealed.clientSecret ? { client_secret: sealed.clientSecret } : {}),
  };
};

const sealedFrom = (tokens: OAuthTokens, before: Sealed): Sealed => ({
  ...before,
  accessToken: tokens.access_token,
  refreshToken: tokens.refresh_token ?? before.refreshToken,
  expiresAt: tokens.expires_in ? Math.floor(Date.now() / 1000 + tokens.expires_in) : undefined,
});

export const exchangeCode = async (
  server: SignedServer,
  {
    code,
    iss,
    state,
    redirectUri,
  }: { code: string; iss?: string; state: State; redirectUri: string },
) => {
  const { meta, sealed } = server;

  const tokens = await exchangeAuthorization(meta.authorizationServer, {
    metadata: metadataOf(meta),
    clientInformation: clientOf(server),
    authorizationCode: code,
    ...(iss ? { iss } : {}),
    codeVerifier: verifierOf(state),
    redirectUri,
    ...(meta.resource ? { resource: meta.resource } : {}),
    fetchFn,
  });

  return sealedFrom(tokens, sealed);
};

export const refreshTokens = async (server: SignedServer, refreshToken: string) => {
  const { meta, sealed } = server;
  // One deadline for the whole refresh, however many requests it takes: the lease counts on it.
  const deadline = AbortSignal.timeout(REFRESH_TIMEOUT_MS);

  const tokens = await refreshAuthorization(meta.authorizationServer, {
    metadata: metadataOf(meta),
    clientInformation: clientOf(server),
    refreshToken,
    ...(meta.resource ? { resource: meta.resource } : {}),
    fetchFn: (url, init) =>
      fetchFn(url, {
        ...init,
        signal: init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline,
      }),
  });

  return sealedFrom(tokens, sealed);
};
