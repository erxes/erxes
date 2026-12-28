import type { McpOAuthMeta } from '@erxes/core-db';
import { z } from 'zod';
import { config } from '~/config';
import { claimsOf, type Sealed, type ServerRow } from './credentials';
import { McpAuthError } from './remote';

const SPACES = ['user', 'org', 'project'];

const SCOPES = [
  'user:profile:read',
  ...SPACES.flatMap((space) => [`${space}:connections:read`, `${space}:connections:write`]),
];

export const oneMcpUrl = () => `${config.integrations.one.mcpUrl}/mcp`;

/** What erxes calls One's server: members connect apps, and One only carries them. */
export const appsNameAt = (url: string) => (url === oneMcpUrl() ? 'Apps' : null);

/** One's sign-in through erxes's own app there; null for another server or with no app set. */
export const oneAppMeta = (url: string): McpOAuthMeta | null => {
  const { app, apiUrl } = config.integrations.one;

  if (!app || url !== oneMcpUrl()) return null;

  return {
    issuer: apiUrl,
    resource: null,
    authorizationServer: apiUrl,
    authorizationEndpoint: `${apiUrl}/oauth/authorize`,
    tokenEndpoint: `${apiUrl}/oauth/token`,
    registrationEndpoint: null,
    tokenAuthMethods: ['client_secret_basic'],
    scopes: SCOPES,
    clientId: null,
    dynamicClient: false,
  };
};

/** erxes's app at One, for One's own server only: any server can name One as its sign-in service. */
export const oneAppFor = (
  url: string,
  meta: Pick<McpOAuthMeta, 'authorizationServer'> | null | undefined,
) => {
  const { app, apiUrl } = config.integrations.one;

  return url === oneMcpUrl() && meta?.authorizationServer === apiUrl ? app : null;
};

/** What One's sign-in page takes beyond OAuth: the app's permission set and the member's email. */
export const oneSignInParams = (row: ServerRow, email: string): Record<string, string> => {
  const app = oneAppFor(row.url, row.oauthMeta);

  if (!app) return {};

  return {
    ...(app.permissionSet ? { permission_set: app.permissionSet } : {}),
    ...(row.ownerId ? { login_hint: email } : {}),
  };
};

export interface OpenApp {
  openApp?: string;
  theme?: 'light' | 'dark';
}

/** The fragment that opens One's page on one app, in the member's theme. No server reads it. */
export const oneFragment = (row: ServerRow, { openApp, theme }: OpenApp) =>
  row.url === oneMcpUrl()
    ? new URLSearchParams({
        ...(openApp ? { one_open_app: openApp } : {}),
        ...(theme ? { one_theme: theme } : {}),
      }).toString()
    : '';

const Claims = z.object({
  organization_ids: z.array(z.string()).optional(),
  project_ids: z.array(z.string()).optional(),
});

/** The space a token acts in, as One's API takes it; without these a call is a personal one. */
const spaceHeaders = (token: string): Record<string, string> => {
  const claims = Claims.safeParse(claimsOf(token)).data;
  const organization = claims?.organization_ids?.[0];
  const project = claims?.project_ids?.[0];

  return {
    ...(organization ? { 'x-one-organization-id': organization } : {}),
    ...(project ? { 'x-one-project-id': project } : {}),
  };
};

/** Signs a call to One's API as the member, in the space they signed in from. */
export const oneApiHeaders = ({ accessToken }: Sealed) => {
  if (!accessToken) throw new McpAuthError(null);

  return { authorization: `Bearer ${accessToken}`, ...spaceHeaders(accessToken) };
};
