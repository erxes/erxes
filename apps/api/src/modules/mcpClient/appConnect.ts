import {
  type AppFormValues,
  CatalogApp,
  type NewAppConnection,
} from '@erxes/core-contract/mcpApps';
import { Id, IntegrationScope } from '@erxes/core-contract';
import { caller, requestOrgId } from '@erxes/core-db';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { randomToken } from '~/lib/crypto';
import { assertOutboundUrl } from '~/lib/outbound';
import { signedToken } from '~/lib/signedToken';
import { logger } from '~/logger';
import { ownerFor } from './access';
import { askedFields, filledForm, readAppForm } from './appForm';
import { ensureAppFits, saveApp } from './appServer';
import { askVault, vaultDashboard, VaultError, type VaultIdentity, vaultOn } from './vaultApi';
import { connectableApp } from './vaultCatalog';

const log = logger.child({ component: 'mcp-apps' });

const TICKET_MS = 10 * 60_000;

const Ticket = z.object({
  orgId: z.string(),
  userId: z.string(),
  scope: IntegrationScope,
  app: CatalogApp,
  name: z.string(),
  reconnectId: Id.optional(),
  state: z.string(),
  nonce: z.string(),
  expiresAt: z.number(),
});

const tickets = signedToken('erxes-app-connect-v1', Ticket);

const Connection = z.object({ id: z.string(), key: z.string() });

const SignInUrl = z.object({ url: z.string(), state: z.string() });

const OAuthDefinition = z.object({ id: z.string() });

const Check = z.object({
  status: z.string(),
  error: z.string().nullish(),
  connection: Connection.nullish(),
});

const identityOf = (scope: IntegrationScope, userId: string): VaultIdentity =>
  scope === 'org'
    ? { identity: requestOrgId(), identityType: 'organization' }
    : { identity: `${requestOrgId()}:${userId}`, identityType: 'user' };

const vaultFrom = ({ id, key }: z.infer<typeof Connection>, { slug }: CatalogApp) => ({
  vaultConnectionId: id,
  vaultConnectionKey: key,
  vaultPlatform: slug,
});

/** Sends what the member entered: a refusal is about their answers, not about the app service. */
const submit = <T>(
  { name }: CatalogApp,
  Answer: z.ZodType<T>,
  path: string,
  body: Record<string, string | AppFormValues>,
) =>
  askVault(Answer, path, { method: 'POST', body: JSON.stringify(body) }).catch((error: unknown) => {
    if (!(error instanceof VaultError) || !error.isRefusal) throw error;

    throw fail('MCP_REFUSED', `${name} refused to connect. Check the details and try again.`);
  });

const signInUrl = (raw: string) => {
  try {
    return assertOutboundUrl(raw).href;
  } catch (err) {
    log.warn({ err }, 'an app sign-in has no address to open');

    throw new VaultError(null);
  }
};

const ensureOn = () => {
  if (!vaultOn()) throw fail('NOT_SET_UP', 'Connecting apps is not set up on this server');
};

const start = async (input: NewAppConnection) => {
  const { slug, scope, formData, reconnectId } = input;
  const { userId } = caller('user');
  const ownerId = ownerFor(scope);
  const { app, definitionId, secretId } = await connectableApp(slug);
  const name = input.name ?? app.name;
  const owner = { app, name, ownerId, reconnectId };

  await ensureAppFits(owner);

  const { description, fields } = await readAppForm(definitionId);
  const asked = askedFields(fields);

  if (asked.length && !formData) {
    return { kind: 'form' as const, app, description, isOAuth: secretId !== null, fields: asked };
  }

  const answers = filledForm(fields, formData ?? {});

  const connected = async (connection: z.infer<typeof Connection>) => ({
    kind: 'connected' as const,
    server: await saveApp(owner, vaultFrom(connection, app)),
  });

  const newRequestId = async () =>
    (await vaultDashboard(identityOf(scope, userId), 1, 1)).requestId;

  if (!secretId) {
    return connected(
      await submit(app, Connection, 'connections', {
        authForm: answers,
        connectionDefinitionId: definitionId,
        requestId: await newRequestId(),
        name,
      }),
    );
  }

  const [definition, requestId] = await Promise.all([
    askVault(OAuthDefinition, `connection-oauth-definitions/view/${encodeURIComponent(slug)}`),
    newRequestId(),
  ]);

  // An app that needs nobody's consent (client credentials) answers with its connection at once.
  const opened = await submit(
    app,
    z.union([SignInUrl, Connection]),
    'connections/oauth/authorize',
    {
      secretId,
      formData: answers,
      connOauthDefId: definition.id,
      requestId,
      name,
    },
  );

  if ('key' in opened) return connected(opened);

  const ticket = tickets.seal({
    orgId: requestOrgId(),
    userId,
    scope,
    app,
    name,
    reconnectId,
    state: opened.state,
    nonce: randomToken(24),
    expiresAt: Date.now() + TICKET_MS,
  });

  return { kind: 'oauth' as const, app, url: signInUrl(opened.url), ticket };
};

export const startAppConnect = async (input: NewAppConnection) => {
  ensureOn();

  try {
    return await start(input);
  } catch (error) {
    if (!(error instanceof VaultError)) throw error;

    throw fail('MCP_UNREACHABLE', 'Apps can’t be connected right now. Try again in a minute.');
  }
};

/** How the sign-in stands; while the app service can't say, it is still pending. */
const checked = (state: string) =>
  askVault(Check, `connections/oauth/check?${new URLSearchParams({ state }).toString()}`).catch(
    (error: unknown) => {
      if (!(error instanceof VaultError)) throw error;

      return { status: error.isRefusal ? 'failure' : 'pending', connection: null, error: null };
    },
  );

export const completeAppConnect = async (token: string) => {
  ensureOn();

  const ticket = tickets.open(token);

  if (ticket?.orgId !== requestOrgId() || ticket.userId !== caller('user').userId) {
    throw fail('INVALID_LINK', 'This sign-in expired. Start again.');
  }

  const { app, name, scope, reconnectId } = ticket;
  const ownerId = ownerFor(scope);
  const { status, connection, error } = await checked(ticket.state);

  if (status === 'failure') {
    log.warn({ app: app.slug, reason: error }, 'an app sign-in failed');

    return { status: 'failed' as const, error: `${app.name} did not finish signing in` };
  }

  if (status !== 'success' || !connection) return { status: 'pending' as const };

  const server = await saveApp({ app, name, ownerId, reconnectId }, vaultFrom(connection, app));

  return { status: 'connected' as const, server };
};
