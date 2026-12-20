import { parseArgs } from 'node:util';
import pino from 'pino';
import { z } from 'zod';
import { createRunner } from './server';

/**
 * The compute runner: `node dist/compute.js [--port 3400] [--max-jobs 12]`. It runs what members'
 * programs and files make it run, so it is started without any of core's settings and reads none:
 * nothing in src/compute may import `~/config`. The default takes all the jobs one API has at
 * once: 4 programs of the assistant's, 4 of MCP clients', 2 documents read and 2 made.
 */
const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '3400' },
    'max-jobs': { type: 'string', default: '12' },
  },
});

const Settings = z.object({
  port: z.coerce.number().int().min(0).max(65_535),
  'max-jobs': z.coerce.number().int().min(1),
});

const { port, 'max-jobs': maxJobs } = Settings.parse(values);

const log = pino();
const server = createRunner({ maxJobs, log });

server.listen(port, () => log.info({ address: server.address(), maxJobs }, 'compute runner ready'));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  // Takes no new jobs; the process exits when the last one running ends.
  process.once(signal, () => {
    log.info({ signal }, 'shutting down');
    server.close();
  });
}
