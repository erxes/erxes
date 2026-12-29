import { db } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import express, { type Express } from 'express';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Logger, SerializedRequest, SerializedResponse } from 'pino';
import { pinoHttp } from 'pino-http';
import { logger } from '~/logger';
import { apiReference } from '~/http/apiReference';
import { authenticate } from '~/http/auth';
import { createRateLimits } from '~/http/rateLimit';
import { requestContext } from '~/http/requestContext';
import { auditExportRouter } from '~/modules/audit/audit.http';
import { downloadRouter, publicFilesRouter, signedFilesRouter } from '~/modules/files/files.http';
import { streamRouter } from '~/modules/live/stream.http';
import { registerAgent, registerMadeAgents, registerPluginAgents } from '~/modules/agents/names';
import { pluginAgent } from '~/modules/agents/pluginAgent';
import { assistantAgent } from '~/modules/assistant/agent';
import { publicArtifactsRouter } from '~/modules/assistant/artifacts.http';
import { madeAgent } from '~/modules/agents/madeAgent';
import { answerError, fail } from '~/http/errors';
import { randomUUID } from '~/lib/crypto';
import { isDraining } from '~/lib/lifecycle';
import { publicJwks } from '~/lib/signing';
import { mcpRoutes } from '~/modules/mcp/mcp.http';
import { oauthRoutes } from '~/modules/oauth/oauth.http';
import { pictureSize, picturesRouter } from '~/modules/customerAuth/customerPictures';
import { customerCors } from '~/modules/customerAuth/customerPortals';
import { paymentCallbackRouter } from '~/modules/payments/payments.http';
import { broadcastLinksRouter } from '~/modules/broadcasts/broadcasts.http';
import { emailEventsRouter } from '~/modules/email/events/events.http';
import { automationHooksRouter } from '~/modules/automations/hooks.http';
import { appHooksRouter } from '~/modules/integrations/appHooks.http';
import { oauthCallbackRouter } from '~/modules/integrations/oauth.http';
import { mcpOAuthRouter } from '~/modules/mcpClient/oauth.http';
import { githubAppRouter } from '~/modules/integrations/githubApp.http';
import { pluginPublicRouter } from '~/modules/plugins/pluginPublic.http';
import { coreApi, openApiDocument } from '~/rpc';
import { openSwitch } from '~/modules/auth/organizationSwitch.http';
import { saasLogin, saasRouter } from '~/modules/saas/saas.http';
import { standingGuard } from '~/modules/saas/saas.service';
import { legacyFilesRouter } from './modules/files/legacyFiles.http';

const REQUEST_ID = /^[\w.:-]{8,100}$/;

/** Where plugins, customers and portals' servers trade a secret or a token for a new token. */
const TOKEN_PATHS = [
  '/core/v1/plugins/token',
  '/core/v1/portal/auth/refresh',
  '/core/v1/portal/auth/social',
  '/core/v1/portal-auth/token',
];

/** Where customers ask for and type sign-up and sign-in codes. */
const CUSTOMER_CODE_PATHS = [
  '/core/v1/portal/auth/sign-up',
  '/core/v1/portal/auth/sign-up/confirm',
  '/core/v1/portal/auth/code',
  '/core/v1/portal/auth/sign-in',
  '/core/v1/portal/auth/sign-in/password',
  '/core/v1/portal/auth/password/reset',
  '/core/v1/portal/me/logins',
  '/core/v1/portal/me/logins/confirm',
];

/** The caller's `X-Request-Id` when it is a plain token, else a new one. Echoed on the response. */
const requestId = (req: IncomingMessage, res: ServerResponse) => {
  const incoming = req.headers['x-request-id'];
  const id = typeof incoming === 'string' && REQUEST_ID.test(incoming) ? incoming : randomUUID();

  res.setHeader('x-request-id', id);

  return id;
};

/**
 * A signed file link, a published report's address or a webhook address is the permission
 * itself, so its token stays out of the logs.
 */
const SIGNED_LINK =
  /^(\/core\/v1\/(?:files\/signed\/|files\/pictures\/[^/?]+\/[^/?]+\/|artifacts\/|automations\/hooks\/[^/?]+\/|integrations\/hooks\/[^/?]+\/|integrations\/apps\/[^/?]+\/hook\/[^/?]+\/))[^/?]+/;

/**
 * One line per request when it ends, plus `req.log` for the route: a child
 * logger with `requestId`, and `orgId` and `actorId` once `authenticate`
 * resolved the caller. Load balancer probes are not logged.
 */
const requestLogger = (log: Logger) =>
  pinoHttp({
    logger: log,
    genReqId: requestId,
    quietReqLogger: true,
    quietResLogger: true,
    customAttributeKeys: { reqId: 'requestId' },
    autoLogging: {
      ignore: (req) => req.url === '/health' || req.url === '/ready',
    },
    customLogLevel: (_req, res, error) => {
      if (error || res.statusCode >= 500) return 'error';

      return res.statusCode >= 400 ? 'warn' : 'info';
    },
    serializers: {
      // Omit both header maps. Integrations can use arbitrary names for credentials,
      // and redirect targets and referrers can carry signed links.
      // oRPC's logging plugin binds a `req` too, with `url` as a URL. The path
      // only: query strings can hold search terms and other personal data.
      req: ({
        method,
        url,
        remoteAddress,
      }: Omit<SerializedRequest, 'url'> & { url: string | URL }) => ({
        method,
        url: (String(url).split('?')[0] ?? '').replace(SIGNED_LINK, '$1[Redacted]'),
        remoteAddress,
      }),
      res: ({ statusCode }: SerializedResponse) => ({ statusCode }),
    },
    customSuccessObject: (req, _res, line: Record<string, unknown>) => ({
      ...line,
      req,
    }),
    customErrorObject: (req, _res, _error, line: Record<string, unknown>) => ({
      ...line,
      req,
    }),
  });

/** The agents this server runs: the assistant, those admins make and plugins' own. */
const registerAgents = () => {
  registerAgent(assistantAgent);
  registerMadeAgents(madeAgent);
  registerPluginAgents(pluginAgent);
};

/** Who may call core's portal API from a browser, and how often: before anything else on its paths. */
const portalLimits = (app: Express, limit: ReturnType<typeof createRateLimits>) => {
  // Portals call these from their own origins (decision 42).
  // A publishable portal key is traded from them too.
  app.use(['/core/v1/portal', '/core/v1/portal-auth'], customerCors);
  app.use(CUSTOMER_CODE_PATHS, limit.customerCode);
  app.use('/core/v1/portal/contact', limit.portalContact);
  app.use('/core/v1/portal/me/picture', limit.customerPicture, pictureSize);
};

export const createApp = (log: Logger = logger): Express => {
  const app = express();
  const limit = createRateLimits();

  registerAgents();

  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(requestLogger(log));
  app.use(requestContext);

  // Signed file links stream bytes: before the JSON parser and sign-in.
  app.use('/core/v1/files/signed', limit.upload, signedFilesRouter);

  portalLimits(app, limit);

  // Guessing passwords and secrets: limited per address before anything else.
  app.use(
    [
      '/core/v1/auth/sign-in',
      '/core/v1/auth/sign-in/2fa',
      '/core/v1/setup',
      '/core/v1/auth/password-reset',
      '/core/v1/auth/invitation',
      '/core/v1/email/reply-tos/confirm',
    ],
    limit.signIn,
  );
  app.use(TOKEN_PATHS, limit.token);

  // The SaaS control plane's own door: signed over the raw body, so before JSON parsing and member authentication.
  // erxes.io's door and sign-in hand-off (its own token; also at the path old erxes used).
  app.use('/core/v1/saas', limit.token, saasRouter);
  app.get('/gateway/pl\\:core/core-login', limit.token, saasLogin);

  // A member opening another of their organisations: a signed link, no sign-in.
  app.get('/core/v1/auth/switch', limit.organizationSwitch, openSwitch);

  // erxes 3.x file links (`<api>/read-file?key=`), at its path and core's: no sign-in, as in 3.x.
  app.use(['/core/v1', '/gateway'], legacyFilesRouter);

  // Callers outside erxes reaching a plugin for one organisation: their raw bodies, no sign-in.
  app.use('/core/v1', pluginPublicRouter(limit.pluginPublic));

  // Email providers report bounces, complaints and deliveries: signed raw bodies, no sign-in.
  app.use('/core/v1', emailEventsRouter(limit.emailEvents));

  app.use('/core/v1', automationHooksRouter(limit.automationHooks));

  app.use('/core/v1', appHooksRouter(limit.appHooks));

  app.use('/core/v1', oauthCallbackRouter, githubAppRouter, mcpOAuthRouter);

  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Ready for traffic: the database answers and the server isn't shutting down.
  app.get('/ready', async (req, res) => {
    if (isDraining()) {
      res.status(503).json({ status: 'draining' });

      return;
    }

    const answered = await db()
      .execute(sql`SELECT 1`)
      .then(
        () => true,
        (error: unknown) => {
          req.log.warn({ err: error }, 'not ready: the database does not answer');

          return false;
        },
      );

    res.status(answered ? 200 : 503).json({ status: answered ? 'ok' : 'unavailable' });
  });

  app.get('/core/v1/openapi.json', openApiDocument);
  // The references Settings › Developer shows: what members, or customers, can call.
  app.get('/core/v1/openapi/member.json', apiReference('member'));
  app.get('/core/v1/openapi/portal.json', apiReference('portal'));

  // Core's public signing keys: plugins verify plugin tokens and auditors
  // verify audit checkpoints with them.
  app.get('/core/v1/.well-known/jwks.json', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=300').json(publicJwks());
  });

  // Payment gateways call back here: signed addresses, confirmed with the gateway.
  app.use('/core/v1', paymentCallbackRouter);

  // A broadcast's own links: unsubscribe, open pixel, tracked clicks (signed per recipient).
  app.use('/core/v1', broadcastLinksRouter);

  // Pictures in emails: files uploaded as public, which mail clients fetch with no sign-in.
  app.use('/core/v1', publicFilesRouter);

  // Customers' pictures, which portals show with no sign-in: a signed address per file.
  app.use('/core/v1', picturesRouter);

  // Reports members published: static pages anyone with the link opens.
  app.use('/core/v1/artifacts', limit.publicArtifact, publicArtifactsRouter);

  // OAuth 2.1 / OpenID Connect, for plugins' own apps and MCP clients: its own authentication.
  app.use(oauthRoutes({ register: limit.oauthRegister, token: limit.token }));
  // The MCP server: apps and API keys acting as a member, signed in its own way.
  app.use(mcpRoutes({ calls: limit.mcp }));

  // Every /core/v1 route needs a signed-in member or a plugin key.
  app.use(
    '/core/v1',
    authenticate,
    standingGuard,
    streamRouter,
    downloadRouter,
    auditExportRouter,
    coreApi,
  );

  app.use(() => {
    throw fail('NOT_FOUND', 'No such route');
  });
  app.use(answerError);

  return app;
};
