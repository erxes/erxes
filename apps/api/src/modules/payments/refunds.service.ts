import type { RefundRequest, SettleRefund } from '@erxes/core-contract';
import { actorOf, caller, type Db, newId, paymentInvoices, paymentRefunds } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { wholeList } from '~/lib/keyset';
import { fail, notFound } from '~/http/errors';
import { oneRow } from '~/lib/rows';
import { logger } from '~/logger';
import { recordAudit } from '~/modules/audit/audit.service';
import { refused } from '~/modules/integrations/refused';
import { gatewayOf } from '~/modules/integrations/registry';
import { gatewayAt, type GatewayRow } from './gateways.service';
import { type InvoiceRow, invoiceWithGateway, shownInvoice } from './invoiceState';
import { resolveInvoiceLines } from './invoiceLines';
import { moneyPending, pointsPending, pointsRefunded } from './pointsRefunded';
import { queueRefundCheck } from './refundChecks';
import { applyRefund, endRefund } from './refundState';

const log = logger.child({ component: 'payments' });

/** Plugins only ever see their own invoices. */
const hiddenFromCaller = (invoice: { source: string }) => {
  const who = caller();

  return who.type === 'plugin' && invoice.source !== who.plugin;
};

const ownInvoice = async (client: Db, id: string) => {
  const row = await invoiceWithGateway(client, id, true);

  if (hiddenFromCaller(row.invoice)) throw notFound('Invoice');

  return row;
};

const refundByDedupeKey = async (client: Db, invoiceId: string, key: string) => {
  const [existing] = await client
    .select()
    .from(paymentRefunds)
    .where(and(eq(paymentRefunds.invoiceId, invoiceId), eq(paymentRefunds.dedupeKey, key)))
    .limit(1);

  return existing ?? null;
};

/**
 * What is left to give back of a paid invoice: money (what the gateway or the recorded methods
 * took, less money refunds) and points (what points paid, less what refunds recorded of them),
 * both less what pending refunds asked for.
 */
const leftOf = (invoice: InvoiceRow, earlier: Awaited<ReturnType<typeof refundsOf>>) => {
  const points = invoice.pointsAmount ?? 0;
  const paid = (invoice.paidAmount ?? invoice.amount) - points;

  if (invoice.status !== 'paid') return { paid, money: 0, points: 0 };

  return {
    paid,
    money: paid - (invoice.refundedAmount - earlier.pointsBack) - earlier.moneyPending,
    points: points - earlier.pointsBack - earlier.pointsPending,
  };
};

/**
 * How much money and points are refunded, checked against what is left and what the gateway
 * can refund. Points alone, or money paid back outside erxes, need no gateway.
 */
const refundPlan = (
  invoice: InvoiceRow,
  gateway: GatewayRow | null,
  input: RefundRequest,
  earlier: Awaited<ReturnType<typeof refundsOf>>,
) => {
  const left = leftOf(invoice, earlier);

  if (left.money + left.points <= 0 && earlier.moneyPending + earlier.pointsPending > 0)
    throw fail('NOT_REFUNDABLE', 'What is left is held by a refund the gateway has not finished');

  if (left.money + left.points <= 0)
    throw fail(
      'NOT_REFUNDABLE',
      `The invoice is ${invoice.status === 'refunded' ? 'already refunded' : invoice.status}`,
    );

  const money = input.amount ?? left.money;
  const points = input.pointsAmount ?? 0;

  if (money > left.money) throw fail('NOT_REFUNDABLE', `Only ${left.money} can still be refunded`);

  if (points > left.points) {
    throw fail('NOT_REFUNDABLE', `Only ${left.points} of what points paid is left to give back`);
  }

  if (money + points === 0) {
    throw fail('NOT_REFUNDABLE', 'Only what points paid is left: send pointsAmount');
  }

  const kept = left.money + left.points - money - points;

  if (input.manual || money === 0) return { money, points, kept, paymentId: null };

  if (!gateway) {
    throw fail(
      'PARTIAL_NOT_SUPPORTED',
      `It was paid by ${invoice.method}: give the money back outside erxes and record it as manual`,
    );
  }

  const { refunds } = gatewayOf(gateway.key).payments;

  if (refunds === 'none')
    throw fail(
      'PARTIAL_NOT_SUPPORTED',
      'This gateway does not refund: refund outside erxes and record it as manual',
    );

  // The gateway's whole payment: all the money it took, none of it refunded yet.
  if (refunds === 'full' && money !== left.paid) {
    throw fail(
      'PARTIAL_NOT_SUPPORTED',
      `${gateway.name} refunds whole payments only: refund the rest outside erxes and record it as manual`,
    );
  }

  if (!invoice.gatewayPaymentId)
    throw fail('NOT_REFUNDABLE', 'The gateway gave no payment id to refund');

  return { money, points, kept, paymentId: invoice.gatewayPaymentId };
};

/**
 * The gateway's refund. A refusal is the outcome, kept on the refund row. Without a clear answer
 * (a timeout, a server error, an answer nobody can read) the money may have gone back: pending.
 */
const gatewayRefund = async (
  invoice: InvoiceRow,
  gateway: GatewayRow,
  input: { paymentId: string; amount: number; note: string; requestId?: string },
) => {
  let asked = false;

  try {
    const { payments, client } = await gatewayAt(gateway);

    asked = true;

    const result = await payments.refund(client, { ...input, state: invoice.payment });

    return {
      status: result.pending ? ('pending' as const) : ('succeeded' as const),
      gatewayRefundId: result.refundId,
      error: null,
    };
  } catch (error) {
    log.warn(
      { invoice: invoice.id, err: error },
      'gateway made no refund, or gave no clear answer',
    );

    return {
      status: !asked || refused(error) ? ('failed' as const) : ('pending' as const),
      gatewayRefundId: null,
      error: (error instanceof Error ? error.message : String(error)).slice(0, 500),
    };
  }
};

/** What the invoice's refunds gave back in points, and what pending ones hold. */
const refundsOf = async (client: Db, invoiceId: string) =>
  oneRow(
    await client
      .select({ pointsBack: pointsRefunded, moneyPending, pointsPending })
      .from(paymentInvoices)
      .where(eq(paymentInvoices.id, invoiceId)),
  );

/**
 * Gives money back for a paid invoice (row locked: two refunds can't both
 * take what is left). Through the gateway when it can — QPay refunds whole
 * payments only — or `manual` to record money paid back outside erxes. A
 * gateway's refusal is kept as a failed refund and changes nothing else: neither
 * part counts. One the gateway hasn't finished is kept pending: what it asks for
 * is held, and booked once the gateway says it succeeded (`refundCheckJob`) or,
 * when the gateway gave no refund to ask about, a member does (`settleRefund`).
 * `pointsAmount` records the money worth of the points it gives back, which the
 * caller reverses once the refund succeeded; points alone are recorded without
 * the gateway.
 */
export const refundInvoice = async (client: Db, input: RefundRequest) => {
  const { invoice, gateway } = await ownInvoice(client, input.id);

  const existing = input.dedupeKey
    ? await refundByDedupeKey(client, invoice.id, input.dedupeKey)
    : null;

  if (existing) return { refund: existing, invoice: await shownInvoice(client, invoice.id) };

  const plan = refundPlan(invoice, gateway, input, await refundsOf(client, invoice.id));

  // Checked before any money moves.
  const keptLines = input.lines ? await resolveInvoiceLines(client, plan.kept, input.lines) : null;

  const outcome =
    plan.paymentId && gateway
      ? await gatewayRefund(invoice, gateway, {
          paymentId: plan.paymentId,
          amount: plan.money,
          note: input.reason,
          ...(input.dedupeKey && { requestId: `${invoice.id}:${input.dedupeKey}` }),
        })
      : { status: 'succeeded' as const, gatewayRefundId: null, error: null };

  const requester = actorOf(caller());

  const refund = oneRow(
    await client
      .insert(paymentRefunds)
      .values({
        id: newId(),
        invoiceId: invoice.id,
        amount: plan.money,
        pointsAmount: plan.points || null,
        reason: input.reason,
        method: plan.paymentId ? 'gateway' : 'manual',
        ...outcome,
        requestedByType: requester.actorType,
        requestedBy: requester.actorId,
        dedupeKey: input.dedupeKey ?? null,
      })
      .returning(),
  );

  if (outcome.status === 'succeeded') await applyRefund(client, invoice, refund, keptLines);

  if (outcome.status === 'pending' && outcome.gatewayRefundId)
    await queueRefundCheck(client, refund, 0);

  return { refund, invoice: await shownInvoice(client, invoice.id) };
};

/**
 * A member says how a refund ended that the gateway never answered for, having looked at the
 * gateway's own dashboard: it is booked like any other, or its money can be refunded again.
 */
export const settleRefund = async (client: Db, input: SettleRefund) => {
  const [refund] = await client
    .select()
    .from(paymentRefunds)
    .where(eq(paymentRefunds.id, input.id))
    .limit(1);

  if (!refund) throw notFound('Refund');

  if (refund.status === 'pending' && refund.gatewayRefundId)
    throw fail('NOT_PENDING', 'The gateway is still working on it: erxes asks it how it ended');

  const { invoice, refund: settled } = await endRefund(client, refund, {
    status: input.status,
    error: input.status === 'failed' ? refund.error : null,
  });

  if (!settled) throw fail('NOT_PENDING', `The refund is ${refund.status}`);

  if (settled.status === 'failed')
    await recordAudit(client, {
      action: 'payment.refund_failed',
      targetType: 'payment_invoice',
      targetId: refund.invoiceId,
      targetLabel: invoice.description,
      metadata: { amount: refund.amount, currency: invoice.currency, reason: refund.reason },
    });

  return settled;
};

export const listRefunds = async (client: Db, id: string) => {
  const [invoice] = await client
    .select({ source: paymentInvoices.source })
    .from(paymentInvoices)
    .where(eq(paymentInvoices.id, id))
    .limit(1);

  if (!invoice || hiddenFromCaller(invoice)) throw notFound('Invoice');

  const rows = await wholeList((limit) =>
    client
      .select()
      .from(paymentRefunds)
      .where(eq(paymentRefunds.invoiceId, id))
      .orderBy(paymentRefunds.createdAt)
      .limit(limit),
  );

  return { data: rows };
};
