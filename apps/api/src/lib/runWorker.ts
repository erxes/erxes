import { type RemoteEnd, runRemote } from '~/compute/client';
import { type AnswerOf, runThread, type WorkerJob } from '~/compute/thread';
import { type WorkerName, WORKERS } from '~/compute/workers';
import { config } from '~/config';
import { logger } from '~/logger';

const log = logger.child({ component: 'workers' });

/**
 * Runs a worker in the compute runner (`COMPUTE_URL`), else in a thread of this process. A runner
 * that can't be reached ends the job `busy`; it never falls back to a thread here, which would
 * put members' programs back beside core's secrets.
 */
export const runWorker = async <T>(
  worker: WorkerName,
  job: WorkerJob,
  answerOf: AnswerOf<T>,
): Promise<RemoteEnd<T>> => {
  const { url } = config.compute;

  const end = url
    ? await runRemote(url, worker, job, answerOf)
    : await runThread(WORKERS[worker], job, answerOf);

  if (end.ended === 'busy') log.error({ err: end.error, worker }, 'the compute runner took no job');

  if (end.ended === 'failed') log.warn({ err: end.error, worker }, 'a worker failed');

  return end;
};
