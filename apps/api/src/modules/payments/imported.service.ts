import type { ImportedInvoice } from '@erxes/core-contract';
import {
  caller,
  type Db,
  integrationConnections,
  newId,
  paymentInvoices,
  sourceOf,
} from '@erxes/core-db';
import { and, eq, inArray } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { recordAudit } from '~/modules/audit/audit.service';
import { PAYMENT_KEYS } from '~/modules/integrations/registry';
import { getOrganization } from '~/modules/organizations/organizations.service';
import { resolveInvoiceLines } from './invoiceLines';
import { invoiceByDedupeKey } from './invoices.service';
import { shownInvoice } from './invoiceState';

/**
 * Keeps an invoice from old erxes as it ended there: paid or cancelled, at its own times. The
 * gateway is never asked and no event is published, so nothing pays, notifies or issues a tax
 * receipt for it again. Retry-safe with `dedupeKey`.
 */
export const importInvoice = async (client: Db, input: ImportedInvoice) => {
  const existing = await invoiceByDedupeKey(client, input.dedupeKey);

  if (existing) return existing;

  const [gateway] = await client
    .select({ id: integrationConnections.id })
    .from(integrationConnections)
    .where(
      and(
        eq(integrationConnections.id, input.gatewayId),
        inArray(integrationConnections.key, PAYMENT_KEYS),
      ),
    );

  if (!gateway) throw fail('NO_GATEWAY', 'That gateway is not connected here');

  const createdAt = new Date(input.createdAt);
  const paidAt = input.status === 'paid' ? new Date(input.paidAt) : null;

  const [row] = await client
    .insert(paymentInvoices)
    .values({
      id: input.id ?? newId(),
      gatewayId: gateway.id,
      source: sourceOf(caller()),
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      amount: input.amount,
      currency: input.currency ?? (await getOrganization(client)).currency,
      description: input.description,
      status: input.status,
      paidAmount: paidAt ? input.amount : 0,
      paidAt,
      expiresAt: createdAt,
      createdAt,
      dedupeKey: input.dedupeKey,
      metadata: input.metadata ?? {},
      lines: await resolveInvoiceLines(client, input.amount, input.lines ?? []),
      taxReceipt: false,
      ebarimtId: null,
    })
    .onConflictDoNothing()
    .returning();

  // Another call with the same dedupe key stored it first.
  if (!row) {
    const first = await invoiceByDedupeKey(client, input.dedupeKey);

    // Its kept id belongs to another invoice.
    if (!first)
      throw fail('TAKEN', `Another invoice already has the id ${input.id}`, {
        field: 'id',
        id: input.id,
      });

    return first;
  }

  await recordAudit(client, {
    action: 'payment.imported',
    targetType: 'payment_invoice',
    targetId: row.id,
    targetLabel: row.description,
    metadata: {
      amount: row.amount,
      currency: row.currency,
      status: row.status,
      source: row.source,
      reference: `${row.referenceType}:${row.referenceId}`,
    },
  });

  return shownInvoice(client, row.id);
};
