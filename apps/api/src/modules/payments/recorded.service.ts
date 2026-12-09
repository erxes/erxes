import type { RecordedPayment } from '@erxes/core-contract';
import { caller, type Db, newId, paymentInvoices, sourceOf } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { recordAudit } from '~/modules/audit/audit.service';
import { publishCoreEvents } from '~/modules/events/events.service';
import { getOrganization } from '~/modules/organizations/organizations.service';
import { resolveInvoiceLines } from './invoiceLines';
import { invoiceByDedupeKey } from './invoices.service';
import { eventPayload, shownInvoice } from './invoiceState';
import { ebarimtIdOf } from './taxConfig';

/**
 * 400 SPLIT_MISMATCH unless the shares add up to what the methods took (`money`: the payment
 * less what points paid), use each method once and `method` has the largest.
 */
const checkSplit = (
  split: NonNullable<RecordedPayment['split']>,
  method: string,
  money: number,
) => {
  const total = split.reduce((sum, share) => sum + share.amount, 0);

  if (total !== money) {
    throw fail('SPLIT_MISMATCH', `The split adds up to ${total}, the methods took ${money}`);
  }

  if (new Set(split.map((share) => share.method)).size !== split.length) {
    throw fail('SPLIT_MISMATCH', 'The split names a method more than once');
  }

  const largest = Math.max(...split.map((share) => share.amount));

  if (split.find((share) => share.method === method)?.amount !== largest) {
    throw fail('SPLIT_MISMATCH', 'The method is not the largest share of the split');
  }
};

/**
 * Records a payment taken outside a gateway (cash, a card terminal, a bank
 * transfer) as an invoice paid in full now. It publishes `core.payment.created`
 * and `core.payment.paid` like a gateway payment, so their subscribers (eBarimt, webhooks,
 * automations, the plugin) treat both alike. Retry-safe with `dedupeKey`. What loyalty
 * points the caller spent paid (`pointsAmount`) is kept as a number; points paying all of
 * it is method `points`.
 */
export const recordPayment = async (client: Db, input: RecordedPayment) => {
  const existing = input.dedupeKey ? await invoiceByDedupeKey(client, input.dedupeKey) : null;

  // A retry gets what the first call stored, whatever it sends this time.
  if (existing) return existing;

  const pointsAmount = input.pointsAmount ?? null;

  if (input.split) checkSplit(input.split, input.method, input.amount - (pointsAmount ?? 0));

  const currency = input.currency ?? (await getOrganization(client)).currency;
  const ebarimtId = await ebarimtIdOf(client, { ...input, currency });

  const [row] = await client
    .insert(paymentInvoices)
    .values({
      id: newId(),
      gatewayId: null,
      method: input.method,
      methodSplit: input.split ?? null,
      pointsAmount,
      source: sourceOf(caller()),
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      referenceNumber: input.referenceNumber ?? null,
      amount: input.amount,
      currency,
      description: input.description,
      status: 'paid',
      paidAmount: input.amount,
      paidAt: sql`now()`,
      expiresAt: sql`now()`,
      dedupeKey: input.dedupeKey ?? null,
      metadata: input.metadata ?? {},
      lines: await resolveInvoiceLines(client, input.amount, input.lines ?? []),
      taxBuyer: input.taxBuyer ?? null,
      taxReceipt: input.taxReceipt ?? true,
      ebarimtId,
    })
    .onConflictDoNothing()
    .returning();

  // Another call with the same dedupe key stored it first.
  if (!row) {
    const first = input.dedupeKey ? await invoiceByDedupeKey(client, input.dedupeKey) : null;

    if (!first) throw new Error('a recorded payment was neither stored nor found');

    return first;
  }

  await publishCoreEvents(client, [
    {
      type: 'core.payment.created',
      entityType: 'payment_invoice',
      entityId: row.id,
      payload: eventPayload(row),
    },
    {
      type: 'core.payment.paid',
      entityType: 'payment_invoice',
      entityId: row.id,
      payload: { ...eventPayload(row), paidAmount: row.amount, gateway: null, settledFrom: null },
    },
  ]);
  await recordAudit(client, {
    action: 'payment.recorded',
    targetType: 'payment_invoice',
    targetId: row.id,
    targetLabel: row.description,
    metadata: {
      amount: row.amount,
      currency: row.currency,
      method: row.method,
      source: row.source,
      reference: `${row.referenceType}:${row.referenceId}`,
      ...(row.pointsAmount !== null && { pointsAmount: row.pointsAmount }),
    },
  });

  return shownInvoice(client, row.id);
};
