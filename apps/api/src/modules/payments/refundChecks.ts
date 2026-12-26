import {
  type Db,
  paymentRefunds,
  QUEUE_SCHEMA,
  runAs,
  system,
  withOrg,
  withSystem,
} from '@erxes/core-db';
import { textArray } from '@erxes/plugin-sdk/filter';
import { and, eq, notExists, sql } from 'drizzle-orm';
import { z } from 'zod';
import { oneRow } from '~/lib/rows';
import { inOrder } from '~/lib/sequence';
import { logger } from '~/logger';
import { defineJob, defineSchedule } from '~/modules/jobs/jobs';
import { gatewayAt } from './gateways.service';
import { invoiceWithGateway } from './invoiceState';
import { endRefund, type RefundRow } from './refundState';

const log = logger.child({ component: 'payments' });

const pendingRefund = (orgId: string, id: string) =>
  withOrg(orgId, async (tx) => {
    const refund = oneRow(
      await tx.select().from(paymentRefunds).where(eq(paymentRefunds.id, id)).limit(1),
    );

    return { refund, ...(await invoiceWithGateway(tx, refund.invoiceId)) };
  });

/** From this round on the checks are hours apart (6 from round 9): someone needs to look. */
const LONG_PENDING_ROUND = 8;

/**
 * How the gateway says a pending refund stands; still pending when it can't be asked, so its
 * amount stays held until the gateway answers. Logged as an error when it can never be asked,
 * or still can't after many rounds.
 */
const askGateway = async (
  { refund, gateway }: Awaited<ReturnType<typeof pendingRefund>>,
  round: number,
) => {
  if (!gateway || !refund.gatewayRefundId) {
    log.error(
      { refund: refund.id, invoice: refund.invoiceId },
      'a pending refund has no gateway or gateway refund id to check it with',
    );

    return 'pending';
  }

  try {
    const { payments, client } = await gatewayAt(gateway);

    return (await payments.refundStatus?.(client, refund.gatewayRefundId)) ?? 'pending';
  } catch (error) {
    const level = round >= LONG_PENDING_ROUND ? 'error' : 'warn';

    log[level]({ refund: refund.id, round, err: error }, 'could not check a pending refund');

    return 'pending';
  }
};

/**
 * Asks the gateway how a refund it left pending ended, until it says. Calls out between two
 * short scopes: not atomic.
 */
export const refundCheckJob = defineJob({
  queue: 'payment.refund-check',
  payload: z.object({ refundId: z.string(), round: z.number() }),
  async handle(job) {
    const { refundId, round } = job.payload;
    const found = await pendingRefund(job.orgId, refundId);

    if (found.refund.status !== 'pending') return;

    const status = await askGateway(found, round);

    await withOrg(job.orgId, async (tx) => {
      if (status === 'pending') await queueRefundCheck(tx, found.refund, round + 1);
      else
        await runAs(system('refund check'), () =>
          endRefund(tx, found.refund, {
            status,
            error: status === 'failed' ? 'The gateway did not complete the refund' : null,
          }),
        );
    });
  },
  /** Its attempts ran out (the database, not the gateway): checks again, so the hold ends. */
  async onDead({ payload }, error, tx) {
    const [refund] = await tx
      .select()
      .from(paymentRefunds)
      .where(eq(paymentRefunds.id, payload.refundId))
      .limit(1);

    if (refund?.status !== 'pending') return;

    log.error({ refund: refund.id, err: error }, 'a pending refund check ran out of attempts');
    await queueRefundCheck(tx, refund, payload.round + 1);
  },
});

/** Most pending refunds end within minutes, some (bank transfers) after days: from 1 minute up to 6 hours. */
const checkDelay = (round: number) => Math.min(60_000 * 2 ** round, 6 * 3_600_000);

export const queueRefundCheck = (client: Db, refund: RefundRow, round: number) =>
  refundCheckJob.enqueue(client, {
    orgId: refund.orgId,
    payload: { refundId: refund.id, round },
    runAt: new Date(Date.now() + checkDelay(round)),
    dedupeKey: `${refund.id}:${round}`,
  });

const jobTable = sql`${sql.identifier(QUEUE_SCHEMA)}.job`;

/** pg-boss's states of a job that still waits or runs. */
const LIVE_JOB_STATES = ['created', 'retry', 'active'];

/**
 * Starts the checks again for each pending refund no check waits for or runs, whatever ended
 * its chain (its dead letter run failed too). pg-boss's tables have no row level security:
 * this matches the job by its organisation and refund.
 */
export const resumeRefundChecks = () =>
  withSystem('refund checks', async (tx) => {
    const lost = await tx
      .select()
      .from(paymentRefunds)
      .where(
        and(
          eq(paymentRefunds.status, 'pending'),
          notExists(sql`(
            select 1 from ${jobTable}
            where name in (${refundCheckJob.queue}, ${`${refundCheckJob.queue}.dead`})
              and state::text = any(${textArray(LIVE_JOB_STATES)})
              and data->>'orgId' = ${paymentRefunds.orgId}
              and data->'payload'->>'refundId' = ${paymentRefunds.id})`),
        ),
      )
      .limit(500);

    await inOrder(lost, (refund) => queueRefundCheck(tx, refund, 0));

    if (lost.length) {
      log.warn({ refunds: lost.map(({ id }) => id) }, 'resumed checks of pending refunds');
    }
  });

export const refundChecksSweep = defineSchedule({
  queue: 'payment.refund-sweep',
  cron: '17 * * * *',
  run: resumeRefundChecks,
});
