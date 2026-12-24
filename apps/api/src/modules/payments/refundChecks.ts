import { type Db, paymentRefunds, runAs, system, withOrg } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { oneRow } from '~/lib/rows';
import { logger } from '~/logger';
import { defineJob } from '~/modules/jobs/jobs';
import { gatewayAt } from './gateways.service';
import { invoiceWithGateway } from './invoiceState';
import { auditFailedRefund, endRefund, type RefundRow } from './refundState';

const log = logger.child({ component: 'payments' });

const pendingRefund = (orgId: string, id: string) =>
  withOrg(orgId, async (tx) => {
    const refund = oneRow(
      await tx.select().from(paymentRefunds).where(eq(paymentRefunds.id, id)).limit(1),
    );

    return { refund, ...(await invoiceWithGateway(tx, refund.invoiceId)) };
  });

/** How the gateway says a pending refund stands; still pending when it can't be asked. */
const askGateway = async ({ refund, gateway }: Awaited<ReturnType<typeof pendingRefund>>) => {
  if (!gateway || !refund.gatewayRefundId) return 'pending';

  try {
    const { payments, client } = await gatewayAt(gateway);

    return (await payments.refundStatus?.(client, refund.gatewayRefundId)) ?? 'pending';
  } catch (error) {
    log.warn({ refund: refund.id, err: error }, 'could not check a pending refund');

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

    const status = await askGateway(found);

    await withOrg(job.orgId, async (tx) => {
      if (status === 'pending') await queueRefundCheck(tx, found.refund, round + 1);
      else
        await runAs(system('refund check'), async () => {
          const { invoice, refund } = await endRefund(tx, found.refund, {
            status,
            error: status === 'failed' ? 'The gateway did not complete the refund' : null,
          });

          if (refund?.status === 'failed') await auditFailedRefund(tx, invoice, refund);
        });
    });
  },
  // A check that kept failing (the database, not the gateway) starts over rather than leave a
  // refund only the gateway may end without anyone asking it.
  async onDead(job, error, tx) {
    const [refund] = await tx
      .select()
      .from(paymentRefunds)
      .where(eq(paymentRefunds.id, job.payload.refundId))
      .limit(1);

    if (refund?.status !== 'pending') return;

    log.warn({ refund: refund.id, error }, 'a refund check kept failing: it starts over');
    await queueRefundCheck(tx, refund, job.payload.round + 1);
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
