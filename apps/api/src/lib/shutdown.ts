import type { Server } from 'node:http';
import { startDraining } from '~/lib/lifecycle';
import { logger } from '~/logger';
import { closeAgents } from '~/modules/agents/host';
import { stopJobs } from '~/modules/jobs/jobs';
import { liveHub } from '~/modules/live/hub';

const REQUESTS_GRACE_MS = 8000;

const log = logger.child({ component: 'main' });

const closeServer = (server: Server) =>
  new Promise<void>((resolve) => {
    const forced = setTimeout(() => {
      log.warn({ graceMs: REQUESTS_GRACE_MS }, 'requests still running: closing anyway');
      server.closeAllConnections();
    }, REQUESTS_GRACE_MS);

    forced.unref();
    server.close(() => {
      clearTimeout(forced);
      resolve();
    });
    server.closeIdleConnections();
  });

/**
 * Graceful shutdown: fail readiness, stop taking connections, end live streams and conversation
 * watches (browsers reconnect to another server), let requests in flight finish (up to 8 s, inside
 * Docker's 10 s stop timeout), then give back the conversations' leases and let jobs in progress
 * finish (up to 30 s).
 */
export const stopServing = async (server: Server) => {
  startDraining();
  liveHub.emit('closing');
  await closeServer(server);
  await Promise.all([stopJobs(), closeAgents(), liveHub.stop()]);
};
