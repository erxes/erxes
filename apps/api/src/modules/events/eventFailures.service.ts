import type { EventFailure } from '@erxes/core-contract';
import { type Db, events } from '@erxes/core-db';
import { inArray } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { recordAudit } from '~/modules/audit/audit.service';
import {
  deleteJobs,
  type FailedJob,
  failedJobCounts,
  failedJobs,
  retryJobs,
} from '~/modules/jobs/failed';
import { storedError } from '~/modules/jobs/jobs';
import { EVENT_QUEUE_PREFIX } from './events.service';

const STATUS = { retry: 'retrying', failed: 'dead' } as const;
const STATE = { retrying: 'retry', dead: 'failed' } as const;

type FailureRef = { consumer: string; eventId: string };

/** A consumer's failed job for an event: its queue and its dedupe key, the event id. */
const refsOf = (refs: FailureRef[]) =>
  refs.map((ref) => ({ name: `${EVENT_QUEUE_PREFIX}${ref.consumer}`, key: ref.eventId }));

const failureOf = (job: FailedJob) => ({
  consumer: job.name.slice(EVENT_QUEUE_PREFIX.length),
  eventId: job.key,
});

export const listEventFailures = async (client: Db, query: { status?: EventFailure['status'] }) => {
  const failed = await failedJobs(client, EVENT_QUEUE_PREFIX, {
    state: query.status && STATE[query.status],
    limit: 200,
  });

  const rows = failed.length
    ? await client
        .select()
        .from(events)
        .where(
          inArray(
            events.id,
            failed.map((job) => job.key),
          ),
        )
    : [];

  const byId = new Map(rows.map((row) => [row.id, row]));
  const counts = await failedJobCounts(client, EVENT_QUEUE_PREFIX);

  return {
    // An event removed by retention has nothing left to show or retry.
    data: failed.flatMap((job) => {
      const event = byId.get(job.key);

      return event
        ? [
            {
              consumer: failureOf(job).consumer,
              status: STATUS[job.state],
              attempts: job.attempts,
              lastError: storedError(job.output),
              failedAt: job.failedAt,
              nextAttemptAt: job.nextAttemptAt,
              event,
            },
          ]
        : [];
    }),
    counts: { retrying: counts.retry, dead: counts.failed },
  };
};

/** Tries failed events again now (one more attempt each). */
export const retryEventFailures = async (
  client: Db,
  input: { failures?: FailureRef[]; allDead?: boolean },
) => {
  if (!input.failures?.length && !input.allDead) {
    throw fail('NOTHING_TO_RETRY', 'Name the failures to retry, or all dead ones');
  }

  const failed = await failedJobs(
    client,
    EVENT_QUEUE_PREFIX,
    input.failures?.length
      ? { refs: refsOf(input.failures), limit: 200 }
      : { state: 'failed', limit: 10_000 },
  );

  await retryJobs(client, failed);

  if (failed.length) {
    await recordAudit(client, {
      action: 'event.failures_retried',
      targetType: 'event',
      metadata: { count: failed.length, failures: failed.slice(0, 50).map(failureOf) },
    });
  }

  return { retried: failed.length };
};

/** Gives up on failed events: they won't be retried or shown again. */
export const dismissEventFailures = async (client: Db, input: { failures: FailureRef[] }) => {
  const failed = await failedJobs(client, EVENT_QUEUE_PREFIX, {
    refs: refsOf(input.failures),
    limit: 200,
  });

  await deleteJobs(client, failed);

  if (failed.length) {
    await recordAudit(client, {
      action: 'event.failures_dismissed',
      targetType: 'event',
      metadata: { count: failed.length, failures: failed.slice(0, 50).map(failureOf) },
    });
  }

  return { dismissed: failed.length };
};
