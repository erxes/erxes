import type { RefundRequest } from '@erxes/core-contract';
import {
  actorOf,
  caller,
  type Db,
  newId,
  paymentInvoices,
  paymentRefunds,
  requestOrgId,
  withOrg,
} from '@erxes/core-db';
import { and, eq, sql } from 'drizzle-orm';
import { wholeList } from '~/lib/keyset';
import { fail, notFound } from '~/http/errors';
import { oneRow } from '~/lib/rows';
import { logger } from '~/logger';
import { recordAudit } from '~/modules/audit/audit.service';
import { publishCoreEvents } from '~/modules/events/events.service';
import { gatewayOf } from '~/modules/integrations/registry';
import { gatewayAt, type GatewayRow } from './gateways.service';
import { eventPayload, type InvoiceRow, invoiceWithGateway, shownInvoice } from './invoiceState';
import { pointsRefunded } from './pointsRefunded';

const log = logger.child({ component: 'payments' });

type RefundRow = typeof paymentRefunds.$inferSelect;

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
 * took, less money refunds) and points (what points paid, less what refunds recorded of them).
 */
const leftOf = (invoice: InvoiceRow, pointsBack: number) => {
  const points = invoice.pointsAmount ?? 0;
  const paid = (invoice.paidAmount ?? invoice.amount) - points;

  if (invoice.status !== 'paid') return { paid, money: 0, points: 0 };

  return { paid, money: paid - (invoice.refundedAmount - pointsBack), points: points - pointsBack };
};

/**
 * How much money and points are refunded, checked against what is left and what the gateway
 * can refund. Points alone, or money paid back outside erxes, need no gateway.
 */
const refundPlan = (
  invoice: InvoiceRow,
  gateway: GatewayRow | null,
  input: RefundRequest,
  pointsBack: number,
) => {
  const left = leftOf(invoice, pointsBack);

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

  const full = money + points === left.money + left.points;

  if (input.manual || money === 0) return { money, points, full, paymentId: null };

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

  return { money, points, full, paymentId: invoice.gatewayPaymentId };
};

/** The gateway's refund; a refusal is the outcome, kept on the refund row. */
const gatewayRefund = async (
  invoice: InvoiceRow,
  gateway: GatewayRow,
  input: { paymentId: string; amount: number; note: string; requestId?: string },
) => {
  try {
    const { payments, client } = await gatewayAt(gateway);
    const result = await payments.refund(client, { ...input, state: invoice.payment });

    return { status: 'succeeded' as const, gatewayRefundId: result.refundId, error: null };
  } catch (error) {
    log.warn({ invoice: invoice.id, err: error }, 'gateway refused a refund');

    return {
      status: 'failed' as const,
      gatewayRefundId: null,
      error: (error instanceof Error ? error.message : String(error)).slice(0, 500),
    };
  }
};

/**
 * Books a succeeded refund on the invoice, its money and its points alike, then its event and
 * audit entry.
 */
const applyRefund = async (
  client: Db,
  invoice: InvoiceRow,
  refund: RefundRow,
  input: { full: boolean; reason: string },
) => {
  const back = refund.amount + (refund.pointsAmount ?? 0);

  const updated = oneRow(
    await client
      .update(paymentInvoices)
      .set({
        refundedAmount: sql`${paymentInvoices.refundedAmount} + ${back}`,
        status: input.full ? 'refunded' : 'paid',
        updatedAt: sql`now()`,
      })
      .where(eq(paymentInvoices.id, invoice.id))
      .returning(),
  );

  await publishCoreEvents(client, {
    type: 'core.payment.refunded',
    entityType: 'payment_invoice',
    entityId: invoice.id,
    payload: {
      ...eventPayload(updated),
      refundId: refund.id,
      refundAmount: refund.amount,
      refundPointsAmount: refund.pointsAmount,
      refundedAmount: updated.refundedAmount,
      full: input.full,
      method: refund.method,
    },
  });
  await recordAudit(client, {
    action: 'payment.refunded',
    targetType: 'payment_invoice',
    targetId: invoice.id,
    targetLabel: invoice.description,
    metadata: {
      amount: refund.amount,
      currency: invoice.currency,
      method: refund.method,
      reason: input.reason,
      source: invoice.source,
      reference: `${invoice.referenceType}:${invoice.referenceId}`,
      ...(refund.pointsAmount !== null && { pointsAmount: refund.pointsAmount }),
    },
  });

  return updated;
};

/** The money worth of points the invoice's refunds gave back so far. */
const pointsBackOf = async (client: Db, invoiceId: string) =>
  oneRow(
    await client
      .select({ points: pointsRefunded })
      .from(paymentInvoices)
      .where(eq(paymentInvoices.id, invoiceId)),
  ).points;

const bookRefund = async (
  client: Db,
  invoice: InvoiceRow,
  plan: ReturnType<typeof refundPlan>,
  input: RefundRequest,
  outcome: Awaited<ReturnType<typeof gatewayRefund>>,
) => {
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

  if (outcome.status !== 'failed')
    await applyRefund(client, invoice, refund, { full: plan.full, reason: input.reason });

  return { refund, invoice: await shownInvoice(client, invoice.id) };
};

const reserveRefund = (orgId: string, input: RefundRequest) =>
  withOrg(orgId, async (tx) => {
    const { invoice, gateway } = await ownInvoice(tx, input.id);

    const existing = input.dedupeKey
      ? await refundByDedupeKey(tx, invoice.id, input.dedupeKey)
      : null;

    if (existing)
      return { result: { refund: existing, invoice: await shownInvoice(tx, invoice.id) } };

    if (invoice.refundInProgress)
      throw fail('NOT_REFUNDABLE', 'A gateway refund is already in progress');

    const plan = refundPlan(invoice, gateway, input, await pointsBackOf(tx, invoice.id));

    if (!plan.paymentId || !gateway) {
      const result = await bookRefund(tx, invoice, plan, input, {
        status: 'succeeded',
        gatewayRefundId: null,
        error: null,
      });

      return { result };
    }

    await tx
      .update(paymentInvoices)
      .set({ refundInProgress: true })
      .where(eq(paymentInvoices.id, invoice.id));

    return { invoice, gateway, plan, paymentId: plan.paymentId };
  });

/** Reserves the invoice before calling its gateway; no concurrent refund can spend the same balance. */
export const refundInvoice = async (input: RefundRequest) => {
  const orgId = requestOrgId();
  const prepared = await reserveRefund(orgId, input);

  if (prepared.result) return prepared.result;

  const { invoice, gateway, plan, paymentId } = prepared;

  const outcome = await gatewayRefund(invoice, gateway, {
    paymentId,
    amount: plan.money,
    note: input.reason,
    ...(input.dedupeKey && { requestId: `${invoice.id}:${input.dedupeKey}` }),
  });

  return withOrg(orgId, async (tx) => {
    await tx
      .update(paymentInvoices)
      .set({ refundInProgress: false })
      .where(eq(paymentInvoices.id, invoice.id));

    return bookRefund(tx, invoice, plan, input, outcome);
  });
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
