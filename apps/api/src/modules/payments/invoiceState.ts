import type { Invoice, WithCorePayload } from '@erxes/core-contract';
import {
  type Db,
  integrationConnections,
  paymentInvoices,
  runAs,
  secrets,
  system,
  withOrg,
} from '@erxes/core-db';
import { SETTLEABLE_STATUSES } from '@erxes/core-db/enums';
import { and, eq, getTableColumns, inArray, ne, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { notFound } from '~/http/errors';
import { hmacSha256 } from '~/lib/crypto';
import { oneRow } from '~/lib/rows';
import { coreKey } from '~/lib/coreKey';
import { logger } from '~/logger';
import { publishCoreEvents } from '~/modules/events/events.service';
import { INTEGRATIONS } from '~/modules/integrations/registry';
import { withSecret } from '~/modules/secrets/vault';
import { gatewayAt } from './gateways.service';
import { moneyPending, pointsRefunded } from './pointsRefunded';

const log = logger.child({ component: 'payments' });

export type InvoiceRow = typeof paymentInvoices.$inferSelect;

const payment = paymentInvoices.payment;

/**
 * How each gateway kind refunds, as SQL over the joined gateway. A paid invoice the gateway gave
 * no payment id for (one imported from old erxes) can't be refunded through it.
 */
const refundKind = sql<Invoice['refundable']['gateway']>`case
  when ${paymentInvoices.status} = 'paid' and ${paymentInvoices.gatewayPaymentId} is null then 'none'
  else case ${integrationConnections.key} ${sql.join(
    INTEGRATIONS.flatMap(({ key, payments }) =>
      payments ? [sql`when ${key} then ${payments.refunds}`] : [],
    ),
    sql` `,
  )} else 'none' end end`;

/** What the gateway collects: the invoice less what loyalty points paid of it. */
export const gatewayAmount = (invoice: Pick<InvoiceRow, 'amount' | 'pointsAmount'>) =>
  invoice.amount - (invoice.pointsAmount ?? 0);

/**
 * Invoices as the API answers them: the payer's part of `payment` (the rest is
 * the gateway's own state), the gateway's kind and the money that can still be
 * refunded (what points paid goes back as points, and a pending refund holds its money).
 */
export const selectInvoices = (client: Db) =>
  client
    .select({
      ...getTableColumns(paymentInvoices),
      payment: {
        qrText: sql<string | null>`${payment} ->> 'qrText'`,
        qrImage: sql<string | null>`${payment} ->> 'qrImage'`,
        shortUrl: sql<string | null>`${payment} ->> 'shortUrl'`,
        links: sql<Invoice['payment']['links']>`coalesce(${payment} -> 'links', '[]'::jsonb)`,
        inApp: sql<Invoice['payment']['inApp']>`${payment} -> 'inApp'`,
        bankTransfer: sql<Invoice['payment']['bankTransfer']>`${payment} -> 'bankTransfer'`,
      },
      gatewayKind: integrationConnections.key,
      refundable: {
        amount: sql<number>`case when ${paymentInvoices.status} = 'paid'
          then coalesce(${paymentInvoices.paidAmount}, ${paymentInvoices.amount})
            - coalesce(${paymentInvoices.pointsAmount}, 0)
            - (${paymentInvoices.refundedAmount} - ${pointsRefunded}) - ${moneyPending}
          else 0 end`.mapWith(Number),
        gateway: refundKind,
      },
    })
    .from(paymentInvoices)
    .leftJoin(integrationConnections, eq(integrationConnections.id, paymentInvoices.gatewayId));

export const shownInvoice = async (client: Db, id: string) =>
  oneRow(await selectInvoices(client).where(eq(paymentInvoices.id, id)).limit(1));

/** Signs the callback address given to the gateway, so callbacks for other ids are refused. */
export const callbackSignature = (invoiceId: string) =>
  hmacSha256(coreKey('erxes-payment-callback-v1'), invoiceId, 'base64url');

/** What `core.payment.*` events carry about the invoice. */
export const eventPayload = (
  invoice: InvoiceRow,
): WithCorePayload<'core.payment.created'>['payload'] => ({
  invoiceId: invoice.id,
  source: invoice.source,
  referenceType: invoice.referenceType,
  referenceId: invoice.referenceId,
  amount: invoice.amount,
  currency: invoice.currency,
  method: invoice.method,
  methodSplit: invoice.methodSplit,
  metadata: invoice.metadata,
  lines: invoice.lines,
  pointsAmount: invoice.pointsAmount,
});

/**
 * Core settles an invoice on the gateway's word, even when a member's or
 * plugin's read (`getInvoice`) is what asked the gateway.
 */
const settledByGateway = <T>(fn: () => T) => runAs(system('payment check'), fn);

const other = alias(paymentInvoices, 'other');
const otherGateway = alias(integrationConnections, 'other_gateway');

/** Invoices, other than this one, a gateway of this kind settled with one of these payments. */
const settledWith = (tx: Db, kind: string, paymentIds: string[], exceptId: string) =>
  tx
    .select({ paymentId: other.gatewayPaymentId })
    .from(other)
    .innerJoin(otherGateway, eq(otherGateway.id, other.gatewayId))
    .where(
      and(
        eq(otherGateway.key, kind),
        inArray(other.gatewayPaymentId, paymentIds),
        ne(other.id, exceptId),
      ),
    );

/** A status a payment the gateway confirms settles (`SETTLEABLE_STATUSES`). */
type Settleable = (typeof SETTLEABLE_STATUSES)[number];

/**
 * Not paid yet, so a payment the gateway confirms would settle it: pending, or cancelled or
 * expired while the payer was still paying. A payment the gateway took is recorded, never
 * dropped.
 */
export const settleable = (status: Invoice['status']): status is Settleable =>
  SETTLEABLE_STATUSES.some((open) => open === status);

const SETTLEABLE = [...SETTLEABLE_STATUSES];

/** What a settled invoice says paid it. */
type Booked = { paidAmount: number; pointsAmount: number | null };

/**
 * What the gateway took, with what points paid before it. Once the invoice was cancelled or
 * expired the caller gave the points back, so a payment after that pays the money alone.
 */
const bookedOf = (invoice: InvoiceRow, gatewayTook: number): Booked =>
  invoice.status === 'cancelled' || invoice.status === 'expired'
    ? { paidAmount: gatewayTook, pointsAmount: null }
    : { paidAmount: gatewayTook + (invoice.pointsAmount ?? 0), pointsAmount: invoice.pointsAmount };

/**
 * Settles the invoice with `paymentId` unless a gateway of the same kind
 * already settled another invoice with it. The lock, held to the end of the
 * transaction, makes checks of two invoices offered the same payment take
 * turns, so the second sees the first's.
 */
const settleWith = async (
  tx: Db,
  invoice: InvoiceRow,
  kind: string,
  booked: Booked,
  paymentId: string | null,
  brought: Record<string, unknown> | null,
) => {
  if (paymentId)
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`payment:${kind}:${paymentId}`}, 0))`,
    );

  const [paid] = await tx
    .update(paymentInvoices)
    .set({
      status: 'paid',
      paidAt: sql`now()`,
      paidAmount: booked.paidAmount,
      pointsAmount: booked.pointsAmount,
      gatewayPaymentId: paymentId,
      payment: brought ? sql`${payment} || ${JSON.stringify(brought)}::jsonb` : undefined,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(paymentInvoices.id, invoice.id),
        inArray(paymentInvoices.status, SETTLEABLE),
        paymentId ? notExists(settledWith(tx, kind, [paymentId], invoice.id)) : undefined,
      ),
    )
    .returning();

  return paid;
};

/**
 * Paid: once (a conditional update), then `core.payment.paid` for whoever
 * waits on it. A gateway payment settles one invoice only: one a gateway of
 * the same kind already settled another invoice with (a payer token replayed
 * to another order, a transfer two invoices match) leaves this one pending,
 * or settles it with the next of `paymentIds`. `brought` is what the
 * callback brought (`payments.callback`), kept now that the gateway
 * confirmed it.
 */
const markPaid = async (
  tx: Db,
  invoice: InvoiceRow,
  kind: string,
  check: { paidAmount: number; paymentId: string | null; paymentIds?: string[] },
  brought: Record<string, unknown> | null,
) => {
  const offered = check.paymentIds ?? [check.paymentId];
  // Read under a lock held to the end of the transaction: a cancel or an expiry
  // may have landed since `refresh` read the invoice, and settling covers it too.
  const was = await current(tx, invoice.id, true);
  const settledFrom = was.status;

  if (!settleable(settledFrom)) return was;

  const booked = bookedOf(was, check.paidAmount);

  // One after another, in the same order for every invoice, so two checks never
  // wait on each other's locks.
  const settleFirst = async (index: number): Promise<InvoiceRow | undefined> => {
    if (index >= offered.length) return undefined;

    const settled = await settleWith(tx, invoice, kind, booked, offered[index] ?? null, brought);

    return settled ?? settleFirst(index + 1);
  };

  const paid = await settleFirst(0);

  if (!paid) {
    const now = await current(tx, invoice.id);

    if (now.status === 'pending')
      log.warn(
        { invoice: invoice.id, offered },
        'only gateway payments that settled other invoices were offered for this one',
      );

    return now;
  }

  if (settledFrom !== 'pending')
    log.warn(
      { invoice: invoice.id, was: settledFrom },
      'the payer paid an invoice that was no longer pending; recorded what the gateway took as paid',
    );

  await settledByGateway(() =>
    publishCoreEvents(tx, {
      type: 'core.payment.paid',
      entityType: 'payment_invoice',
      entityId: invoice.id,
      payload: { ...eventPayload(paid), paidAmount: booked.paidAmount, gateway: kind, settledFrom },
    }),
  );

  return paid;
};

/** Expired: once (a conditional update, like `markPaid`), then `core.payment.expired`. */
const markExpired = async (tx: Db, invoice: InvoiceRow) => {
  const [expired] = await tx
    .update(paymentInvoices)
    .set({ status: 'expired', updatedAt: sql`now()` })
    .where(and(eq(paymentInvoices.id, invoice.id), eq(paymentInvoices.status, 'pending')))
    .returning();

  if (!expired) return current(tx, invoice.id);

  await settledByGateway(() =>
    publishCoreEvents(tx, {
      type: 'core.payment.expired',
      entityType: 'payment_invoice',
      entityId: invoice.id,
      payload: eventPayload(expired),
    }),
  );

  return expired;
};

/**
 * The invoice as stored now (after a conditional update found it already
 * settled); with `lock`, its row stays locked to the end of the transaction.
 */
const current = async (tx: Db, id: string, lock = false) => {
  const found = tx.select().from(paymentInvoices).where(eq(paymentInvoices.id, id)).limit(1);

  return oneRow(await (lock ? found.for('update') : found));
};

const invoicesWithGateway = (client: Db) =>
  client
    .select({ invoice: paymentInvoices, gateway: integrationConnections, secret: secrets })
    .from(paymentInvoices)
    .leftJoin(integrationConnections, eq(integrationConnections.id, paymentInvoices.gatewayId))
    .leftJoin(secrets, eq(secrets.id, integrationConnections.secretId));

/** The organisation's invoice with its gateway (null for a payment recorded outside one). */
export const invoiceWithGateway = async (tx: Db, id: string, lock = false) => {
  const found = invoicesWithGateway(tx).where(eq(paymentInvoices.id, id)).limit(1);
  const [row] = await (lock ? found.for('update', { of: paymentInvoices }) : found);

  if (!row) throw notFound('Invoice');

  return { invoice: row.invoice, gateway: withSecret(row.gateway, row.secret) };
};

/**
 * Asks the gateway about a pending invoice and records the answer. The call
 * sits between two short scopes, so no transaction waits on the gateway, and
 * marking paid or expired is conditional on the invoice's status: checks
 * running at once settle it once. Call it outside any scope.
 *
 * `callback` is set when the gateway calls, or sends the payer back: then a
 * cancelled or expired invoice is asked about too, because the payer may have
 * paid after all and a payment the gateway took must be recorded. Reads and
 * background checks leave those alone. `callback.body` is what the gateway
 * posted: what it needs from it (`payments.callback`) is kept for later checks
 * without replacing what an earlier callback brought, and replaces it once the
 * gateway confirms the payment.
 */
export const refresh = async (orgId: string, id: string, callback?: { body?: unknown }) => {
  const { invoice, gateway } = await withOrg(orgId, (tx) => invoiceWithGateway(tx, id));

  const asked =
    invoice.status === 'pending' || (callback !== undefined && settleable(invoice.status));

  if (!asked || !invoice.gatewayInvoiceId || !gateway) {
    return { invoice, gateway };
  }

  const { payments, client } = await gatewayAt(gateway);
  const amount = gatewayAmount(invoice);

  const brought =
    callback?.body === undefined
      ? null
      : (payments.callback?.(callback.body, { invoiceId: invoice.id, amount }) ?? null);

  if (brought)
    await withOrg(orgId, (tx) =>
      tx
        .update(paymentInvoices)
        .set({ payment: sql`${JSON.stringify(brought)}::jsonb || ${payment}` })
        .where(
          and(eq(paymentInvoices.id, invoice.id), inArray(paymentInvoices.status, SETTLEABLE)),
        ),
    );

  const check = await payments.check(client, {
    gatewayInvoiceId: invoice.gatewayInvoiceId,
    amount,
    state: { ...invoice.payment, ...brought },
    cancelled: invoice.status === 'cancelled',
  });

  return withOrg(orgId, async (tx) => {
    if (check.paid) {
      const settled = await markPaid(tx, invoice, gateway.key, check, brought);

      if (settled.status !== 'pending' || settled.expiresAt.getTime() >= Date.now())
        return { invoice: settled, gateway };
    }

    if (invoice.expiresAt.getTime() < Date.now())
      return { invoice: await markExpired(tx, invoice), gateway };

    return { invoice, gateway };
  });
};
