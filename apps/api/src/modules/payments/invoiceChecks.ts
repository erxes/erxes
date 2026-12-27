import { type Db, withOrg } from '@erxes/core-db';
import { z } from 'zod';
import { logger } from '~/logger';
import { defineJob } from '~/modules/jobs/jobs';
import { type InvoiceRow, invoiceWithGateway, refresh } from './invoiceState';

// Asking gateways again about invoices whose callbacks may be lost: pending ones until they
// settle or expire, cancelled ones until no payer can still be paying, and ones a callback found
// cancelled or expired a few more times.

const log = logger.child({ component: 'payments' });

/** Cancelled or expired, and the gateway hasn't confirmed a payment for it. */
const unconfirmedLate = (invoice: InvoiceRow) =>
  invoice.status === 'cancelled' || invoice.status === 'expired';

/**
 * `refresh` for a gateway's callback, or a payer back from its page. A
 * cancelled or expired invoice the gateway doesn't confirm a payment for yet
 * is asked about again a few times (`LATE_CHECKS`): the gateway may confirm it
 * later without calling again, and the background checks stop at an invoice
 * that isn't pending.
 */
export const refreshForCallback = async (
  orgId: string,
  id: string,
  callback: { body?: unknown },
) => {
  const checked = await refresh(orgId, id, callback);

  if (checked.gateway && checked.invoice.gatewayInvoiceId && unconfirmedLate(checked.invoice))
    await withOrg(orgId, (tx) => queueLateCheck(tx, checked.invoice, 0));

  return checked;
};

/**
 * How long past its expiry an invoice whose gateway keeps failing is still asked about. A
 * driver's check fails the same way on a request that never got through and on an answer it
 * doesn't know (MonPay's `Expired`), so the checks must end.
 */
const GIVE_UP_MS = 7 * 24 * 60 * 60_000;

/**
 * Background check of pending invoices (callbacks can be lost). Calls out: not
 * atomic. A gateway that can't be reached keeps the invoice pending and the
 * checks going, further and further apart once it expires (`checkDelay`), for
 * a week (`GIVE_UP_MS`). A `late` check asks about a
 * cancelled or expired invoice a callback left unconfirmed (`refreshForCallback`),
 * until the gateway confirms it or `LATE_CHECKS` run out. A `cancelled` check asks about one
 * cancelled here (`queueCancelledCheck`) until the gateway answers past its expiry, or
 * `GIVE_UP_MS` past it.
 */
export const paymentCheckJob = defineJob({
  queue: 'payment.check',
  retry: { attempts: 3 },
  payload: z.object({
    invoiceId: z.string(),
    round: z.number(),
    late: z.boolean().optional(),
    cancelled: z.boolean().optional(),
  }),
  async handle(job) {
    const { invoiceId, round, late, cancelled } = job.payload;
    const asked = late || cancelled ? {} : undefined;

    const { invoice, reached } = await refresh(job.orgId, invoiceId, asked).then(
      (checked) => ({ invoice: checked.invoice, reached: true }),
      async (error: unknown) => {
        log.warn({ invoice: invoiceId, round, err: error }, 'could not check a pending invoice');

        const stored = await withOrg(job.orgId, (tx) => invoiceWithGateway(tx, invoiceId));

        return { invoice: stored.invoice, reached: false };
      },
    );

    if (cancelled) {
      if (!unconfirmedLate(invoice)) return;

      const sinceExpiry = Date.now() - invoice.expiresAt.getTime();

      if (sinceExpiry < CANCELLED_GRACE_MS || (!reached && sinceExpiry < GIVE_UP_MS)) {
        await withOrg(job.orgId, (tx) => queueCancelledCheck(tx, invoice, round + 1));
      } else if (!reached) {
        log.error(
          { invoice: invoiceId, round },
          'gave up checking a cancelled invoice its gateway kept failing for',
        );
      }

      return;
    }

    if (late) {
      if (unconfirmedLate(invoice) && round + 1 < LATE_CHECKS.length)
        await withOrg(job.orgId, (tx) => queueLateCheck(tx, invoice, round + 1));

      return;
    }

    if (invoice.status !== 'pending') return;

    if (invoice.expiresAt.getTime() + GIVE_UP_MS < Date.now()) {
      log.error(
        { invoice: invoiceId, round },
        'gave up checking an invoice its gateway kept failing for',
      );

      return;
    }

    await withOrg(job.orgId, (tx) => queueCheck(tx, invoice, round + 1));
  },
});

/**
 * How long until check `round`: most payers pay within a minute of seeing the
 * QR, so every 5 s for the first minute, every 15 s for the next four, then
 * every minute until the invoice expires. Only a gateway that can't be reached
 * leaves an expired invoice pending: then the wait grows with the time since it
 * expired, up to a day, so a payment made before that is still found once the
 * gateway answers.
 */
const checkDelay = (round: number, expiresAt: Date) => {
  if (round < 12) return 5_000;

  if (round < 28) return 15_000;

  return Math.min(Math.max(Date.now() - expiresAt.getTime(), 60_000), 24 * 60 * 60_000);
};

/** Checks a pending invoice with the gateway (`checkDelay`), so a lost callback still settles it. */
export const queueCheck = (client: Db, invoice: InvoiceRow, round: number) =>
  paymentCheckJob.enqueue(client, {
    orgId: invoice.orgId,
    payload: { invoiceId: invoice.id, round },
    runAt: new Date(Date.now() + checkDelay(round, invoice.expiresAt)),
    dedupeKey: `${invoice.id}:${round}`,
  });

/**
 * The waits before each late check (`refreshForCallback`): five more questions
 * to the gateway over about two hours, then none.
 */
const LATE_CHECKS = [1, 5, 15, 30, 60].map((minutes) => minutes * 60_000);

/** Asks the gateway about a cancelled or expired invoice again (`LATE_CHECKS`). */
const queueLateCheck = (client: Db, invoice: InvoiceRow, round: number) =>
  paymentCheckJob.enqueue(client, {
    orgId: invoice.orgId,
    payload: { invoiceId: invoice.id, round, late: true },
    runAt: new Date(Date.now() + (LATE_CHECKS[round] ?? 0)),
    dedupeKey: `${invoice.id}:late:${round}`,
  });

/** How long past its expiry a cancelled invoice is asked about: the payer may have just paid. */
const CANCELLED_GRACE_MS = 60 * 60_000;

/**
 * Asks the gateway about an invoice cancelled here, whose cancel at the gateway is best effort: the
 * payer may still pay, and the callback may be lost. Waits as `LATE_CHECKS`, then every hour; past
 * its expiry only a gateway that can't be reached is still asked, up to a day apart, for a week.
 */
export const queueCancelledCheck = (client: Db, invoice: InvoiceRow, round: number) => {
  const sinceExpiry = Date.now() - invoice.expiresAt.getTime();
  const later = Math.min(Math.max(sinceExpiry, 60 * 60_000), 24 * 60 * 60_000);

  return paymentCheckJob.enqueue(client, {
    orgId: invoice.orgId,
    payload: { invoiceId: invoice.id, round, cancelled: true },
    runAt: new Date(Date.now() + (LATE_CHECKS[round] ?? later)),
    dedupeKey: `${invoice.id}:cancelled:${round}`,
  });
};
