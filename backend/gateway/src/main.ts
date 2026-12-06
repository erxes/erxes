import 'erxes-api-shared/instrument';
import './sentry-instrument';
import * as Sentry from '@sentry/node';
import * as dotenv from 'dotenv';

import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import * as http from 'http';
import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';
import { Queue } from 'bullmq';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { createProxyMiddleware } from 'http-proxy-middleware';

import { retryGetProxyTargets } from '~/proxy/targets';
import { startRouter, stopRouter } from '~/apollo-router';
import { csrfMiddleware } from '~/middlewares/csrfMiddleware';
import userMiddleware from '~/middlewares/userMiddleware';
import { initMQWorkers } from '~/mq/workers/workers';
import {
  applyDataExtensionsProxy,
  refuseDataExtensionsPluginProxy,
  applyProxiesCoreless,
  applyProxyToCore,
  proxyReq,
} from '~/proxy/middleware';

import {
  applyTrustProxy,
  decodeAgentToolsAuthHeader,
  DEFAULT_JOB_OPTIONS,
  errorLogger,
  flushTelemetry,
  getPlugin,
  getPlugins,
  getSubdomain,
  isDev,
  redis,
  requestLogger,
  setActivePlugins,
  setLoggerService,
} from 'erxes-api-shared/utils';
import { generateModels } from '~/connectionResolver';
import { applyGraphqlLimiters } from '~/middlewares/graphql-limiter';
import {
  startSubscriptionServer,
  stopSubscriptionServer,
} from './subscription';
import { isValidLocaleParams, resolveLocale } from '~/util/locales';

dotenv.config();

const port = process.env.PORT ? Number(process.env.PORT) : 4000;
const { DOMAIN, WIDGETS_DOMAIN, ALLOWED_ORIGINS, ALLOWED_DOMAINS } =
  process.env;

const corsOptions = {
  credentials: true,
  origin: [
    DOMAIN ? DOMAIN : 'http://localhost:3000',
    WIDGETS_DOMAIN ? WIDGETS_DOMAIN : 'http://localhost:3200',
    ...(ALLOWED_DOMAINS || '').split(','),
    'https://studio.apollographql.com',
    ...(ALLOWED_ORIGINS || '').split(',').map((c) => c && RegExp(c)),

    ...(isDev
      ? [
          'http://localhost:3001',
          'http://localhost:5173',
          'http://localhost:4200',
          'http://localhost:7002',
        ]
      : []),
  ],
};

const myQueue = new Queue('gateway-service-discovery', {
  connection: redis as any,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});

const serverAdapter = new ExpressAdapter();

createBullBoard({
  queues: [new BullMQAdapter(myQueue)],
  serverAdapter: serverAdapter,
});

serverAdapter.setBasePath('/bullmq-board');

Sentry.getGlobalScope().setTags({
  plugin: 'gateway',
  service: 'gateway',
});
setLoggerService('gateway');

const app = express();
applyTrustProxy(app);

app.use(cookieParser());
// first thing: the request id every plugin will see (router propagates all headers) + failed/slow/aborted lines
app.use(requestLogger());

const gatewayRateLimiter: RateLimitRequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5000, // generous global cap per IP
  standardHeaders: true,
  legacyHeaders: false,
  // Signed agent calls all originate from core-api's address; a per-IP cap
  // would throttle every tenant's agent together.
  skip: (req) =>
    req.path === '/health' ||
    req.path.startsWith('/bullmq-board') ||
    decodeAgentToolsAuthHeader(req.headers) !== null,
});

app.use(gatewayRateLimiter);

app.use(async (req, res, next) => {
  const appToken = req.headers['x-app-api-token'] as string;

  if (appToken) {
    try {
      const subdomain = getSubdomain(req);
      const cacheKey = `app_token:${subdomain}:${appToken}`;

      let isValid = await redis.get(cacheKey);

      if (isValid === null) {
        const models = await generateModels(subdomain);
        const appInDb = await models.Apps.findOne({
          token: appToken,
          status: 'active',
        });
        isValid = appInDb ? '1' : '0';
        await redis.set(cacheKey, isValid, 'EX', 3600);
      }

      if (isValid === '1') {
        // A valid app token authenticates the *caller*, but it must NOT relax
        // browser cross-origin protection. Reuse the same allowlist as the
        // default branch so credentialed responses are only granted to
        // configured origins (DOMAIN, WIDGETS_DOMAIN, ALLOWED_DOMAINS,
        // ALLOWED_ORIGINS, plus the dev-mode local hosts). This closes the
        // CSRF surface flagged by CodeQL js/cors-permissive-configuration
        // (alert #1125) without breaking legitimate multi-tenant clients.
        return cors(corsOptions)(req, res, next);
      }
    } catch {
      // Fall through to regular CORS
    }
  }

  return cors(corsOptions)(req, res, next);
});

app.use(csrfMiddleware(corsOptions.origin.filter(Boolean)));
app.use(userMiddleware);

app.use('/bullmq-board', serverAdapter.getRouter());

app.get('/health', async (_req, res) => {
  res.end('ok');
});

app.get('/debug-sentry', () => {
  throw new Error('Sentry test error (gateway): ' + new Date().toISOString());
});

app.get('/locales/:lng/:file', async (req, res) => {
  const { lng, file } = req.params;

  if (!isValidLocaleParams(lng, file)) {
    return res.status(400).send('Invalid locale');
  }

  const locale = await resolveLocale(lng, file);

  if (locale === null) {
    return res.status(404).send('Locale not found');
  }

  // Without this the browser applies heuristic freshness and never revalidates,
  // so an edited translation only reaches people once their cache expires.
  // `no-cache` still allows the ETag to answer with a cheap 304.
  res.set('Cache-Control', 'no-cache');

  return res.json(locale);
});

refuseDataExtensionsPluginProxy(app);

app.use('/pl:serviceName', async (req, res) => {
  try {
    const serviceName: string = req.params.serviceName.replace(':', '');
    // const path = req.path;

    // // Forbid access to trpc endpoints
    // if (path.startsWith('/trpc')) {
    //   return res.status(403).json({
    //     error: 'Access to trpc endpoints through plugin proxy is forbidden',
    //   });
    // }

    const service = await getPlugin(serviceName);

    const targetUrl = service.address;

    if (targetUrl) {
      // Proxy the request to the target service using the custom headers
      return createProxyMiddleware({
        target: targetUrl,
        changeOrigin: true, // Change the origin header to the target URL's origin
        on: {
          proxyReq,
        },
        pathRewrite: {
          [`^/pl:${serviceName}`]: '/', // Rewriting the path if needed
        },
      })(req, res); // Forward the request to the target service
    } else {
      // Service not found, return 404
      res.status(404).send('Service not found');
    }
  } catch {
    res.status(500).send('Error fetching services');
  }
});

let httpServer: http.Server;

async function start() {
  try {
    const enabledPlugins = await getPlugins();
    await setActivePlugins(enabledPlugins);

    // Initial fetch of the proxy targets
    global.currentTargets = await retryGetProxyTargets();

    // Initialize MQ workers
    console.log('Initializing MQ workers...');
    await initMQWorkers(redis);
    console.log('MQ workers initialized');

    // Start the router with the initial targets
    console.log('Starting the router...');
    await startRouter(global.currentTargets);
    console.log('Router started successfully');

    // Apply the initial proxy middleware
    applyGraphqlLimiters(app);
    applyDataExtensionsProxy(app, global.currentTargets);
    applyProxiesCoreless(app);
    applyProxyToCore(app, global.currentTargets);

    Sentry.setupExpressErrorHandler(app);
    // after Sentry: unhandled errors become one JSON line instead of a plain stack trace
    app.use(errorLogger());

    // Start the HTTP server
    httpServer = http.createServer(app);
    await new Promise<void>((resolve) => httpServer.listen({ port }, resolve));

    await startSubscriptionServer(httpServer);
    console.log(`Server is running at http://localhost:${port}/`);
  } catch (error) {
    console.error('Error starting the server:', error);
    process.exit(1);
  }
}

// Graceful shutdown for SIGINT and SIGTERM
(['SIGINT', 'SIGTERM'] as NodeJS.Signals[]).forEach((signal) => {
  process.on(signal, async () => {
    console.log(`Exiting on signal ${signal}`);

    try {
      stopRouter(signal);
      await stopSubscriptionServer();
      if (httpServer) {
        await new Promise((resolve) => httpServer.close(resolve));
      }
      await flushTelemetry();
      process.exit(0);
    } catch (error) {
      console.error('Error during shutdown:', error);
      process.exit(1);
    }
  });
});

start();
