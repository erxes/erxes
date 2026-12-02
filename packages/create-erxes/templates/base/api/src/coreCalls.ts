import { verifyCoreAgentSetup, verifyCoreEvent, verifyCoreJob } from '@erxes/plugin-sdk';
import express, { type Request } from 'express';
import { config, PLUGIN } from '#/config.ts';
import { AGENTS } from '#/core.ts';
import { runJob } from '#/jobs.ts';
import { onBotEvent } from '#/modules/bot/bot.ts';
import { helperSetup, onAgentEvent } from '#/modules/helper/helper.ts';

const options = { coreUrl: config.coreUrl, plugin: PLUGIN };

/** Core's token signs the raw body, so it stays text. */
const rawBody = (req: Request) => (typeof req.body === 'string' ? req.body : '');

/**
 * What core calls, each checked with core's token for this plugin: jobs (`src/jobs.ts`), the
 * agents' setup (`modules/helper`) and the events the manifest subscribes to.
 */
export const coreCalls = express.Router();

coreCalls.use(express.text({ type: '*/*' }));

coreCalls.post('/jobs/:name', async (req, res) => {
  const job = await verifyCoreJob(req.headers.authorization, rawBody(req), options).catch(
    () => null,
  );

  if (!job) {
    res.sendStatus(401);

    return;
  }

  // A throw answers 500 and core retries it.
  await runJob(job);
  res.sendStatus(204);
});

coreCalls.post('/agents/:key/setup', async (req, res) => {
  const request = await verifyCoreAgentSetup(
    req.headers.authorization,
    rawBody(req),
    options,
  ).catch(() => null);

  if (!request) {
    res.sendStatus(401);

    return;
  }

  const answer = request.key === AGENTS.helper ? await helperSetup(request) : null;

  if (answer) res.json(answer);
  else res.sendStatus(404);
});

coreCalls.post('/events', async (req, res) => {
  const event = await verifyCoreEvent(req.headers.authorization, rawBody(req), options).catch(
    () => null,
  );

  if (!event) {
    res.sendStatus(401);

    return;
  }

  // Anything but 2xx is retried; handle each event id once.
  onAgentEvent(event);
  await onBotEvent(event);
  res.sendStatus(204);
});
