import type { CursorQuery, EbarimtReceipt, PortalBill, TaxBuyer } from '@erxes/core-contract';
import {
  caller,
  type Db,
  ebarimtReceipts,
  paymentInvoices,
  requestOrgId,
  withOrg,
} from '@erxes/core-db';
import { and, desc, eq, getTableColumns, isNull, or, sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { keysetPage } from '~/lib/keyset';
import { recordAudit } from '~/modules/audit/audit.service';
import { configOf, RECEIPT_CURRENCY } from './plan';
import { findCompany } from './posapi';
import { queueReceiptSync, recordAnswer } from './sync';

/** A plugin reads and changes only its own invoices' receipts. */
const ownSource = () => {
  const who = caller();

  return who.type === 'plugin' ? who.plugin : null;
};

/**
 * Receipts with whose record they are for (what the plugin that recorded one said, else its
 * invoice's) and their currency (a recorded one is in tögrög).
 */
export const selectReceipts = (client: Db) =>
  client
    .select({
      ...getTableColumns(ebarimtReceipts),
      source: sql<string>`coalesce(${ebarimtReceipts.source}, ${paymentInvoices.source})`,
      referenceType: sql<string>`coalesce(${ebarimtReceipts.referenceType}, ${paymentInvoices.referenceType})`,
      referenceId: sql<string>`coalesce(${ebarimtReceipts.referenceId}, ${paymentInvoices.referenceId})`,
      currency: sql<string>`coalesce(${paymentInvoices.currency}, ${RECEIPT_CURRENCY})`,
      recorded: sql<boolean>`${ebarimtReceipts.source} is not null`,
    })
    .from(ebarimtReceipts)
    .leftJoin(paymentInvoices, eq(paymentInvoices.id, ebarimtReceipts.invoiceId));

/**
 * The receipt's own `source` or `referenceId` is the value (one a plugin recorded), else its
 * invoice's is. A subquery, so the list's count needs no join.
 */
const whoseIs = (column: 'source' | 'referenceId', value: string) =>
  or(
    eq(ebarimtReceipts[column], value),
    and(
      isNull(ebarimtReceipts.source),
      sql`exists (select 1 from ${paymentInvoices} where ${paymentInvoices.id} = ${ebarimtReceipts.invoiceId} and ${paymentInvoices[column]} = ${value})`,
    ),
  );

export const listReceipts = (
  client: Db,
  query: CursorQuery & {
    invoiceId?: string;
    source?: string;
    referenceId?: string;
    status?: EbarimtReceipt['status'];
    /** false: only those core sent (the integration's state counts those it can send again). */
    recorded?: false;
  },
) => {
  const source = ownSource() ?? query.source;

  return keysetPage(
    client,
    {
      table: ebarimtReceipts,
      id: ebarimtReceipts.id,
      createdAt: ebarimtReceipts.createdAt,
      countCap: 10_000,
    },
    and(
      query.invoiceId ? eq(ebarimtReceipts.invoiceId, query.invoiceId) : undefined,
      query.status ? eq(ebarimtReceipts.status, query.status) : undefined,
      query.recorded === false ? isNull(ebarimtReceipts.source) : undefined,
      source ? whoseIs('source', source) : undefined,
      query.referenceId ? whoseIs('referenceId', query.referenceId) : undefined,
    ),
    query,
    (where, orderBy, limit) =>
      selectReceipts(client)
        .where(where)
        .orderBy(...orderBy, desc(ebarimtReceipts.id))
        .limit(limit),
  );
};

/**
 * The caller's invoice (a plugin's own) and its eBarimt config, which must be on.
 * 404, 409 EBARIMT_NOT_SET_UP.
 */
const invoiceToSync = async (tx: Db, invoiceId: string) => {
  const [invoice] = await tx
    .select()
    .from(paymentInvoices)
    .where(eq(paymentInvoices.id, invoiceId))
    .limit(1);

  const source = ownSource();

  if (!invoice || (source && invoice.source !== source)) throw notFound('Invoice');

  const settings = await configOf(tx, invoice.ebarimtId);

  if (settings?.status !== 'active') {
    throw fail('EBARIMT_NOT_SET_UP', 'Turn eBarimt on first (Settings › Integrations)');
  }

  return { invoice, settings };
};

/** Queues a sync of the invoice's receipt: a failed one goes again, a missing one is issued. */
export const requestSync = async (client: Db, invoiceId: string) => {
  const { invoice } = await invoiceToSync(client, invoiceId);

  await queueReceiptSync(client, invoice);

  return { ok: true as const };
};

/**
 * Sets an unconfirmed receipt aside (inactive, still listed) and syncs its invoice, which issues a
 * new one. Staff do it once the eBarimt portal shows no bill for the sale.
 * 404, 409 RECEIPT_NOT_UNCONFIRMED / EBARIMT_NOT_SET_UP.
 */
export const sendAgain = async (client: Db, id: string) => {
  const [receipt] = await client
    .select()
    .from(ebarimtReceipts)
    .where(eq(ebarimtReceipts.id, id))
    .limit(1);

  if (!receipt?.invoiceId) throw notFound('Receipt');

  const { invoice } = await invoiceToSync(client, receipt.invoiceId);

  const [aside] = await client
    .update(ebarimtReceipts)
    .set({ inactiveAt: sql`now()`, updatedAt: sql`now()` })
    .where(
      and(
        eq(ebarimtReceipts.id, receipt.id),
        eq(ebarimtReceipts.kind, 'put'),
        eq(ebarimtReceipts.status, 'unconfirmed'),
        isNull(ebarimtReceipts.inactiveAt),
      ),
    )
    .returning({ id: ebarimtReceipts.id });

  if (!aside) {
    throw fail(
      'RECEIPT_NOT_UNCONFIRMED',
      'Only an unconfirmed receipt still in force can be sent again',
    );
  }

  await recordAudit(client, {
    action: 'ebarimt.receipt_sent_again',
    targetType: 'ebarimt_receipt',
    targetId: receipt.id,
    targetLabel: invoice.description,
    metadata: { invoiceId: invoice.id },
  });
  await queueReceiptSync(client, invoice);

  return { ok: true as const };
};

/**
 * Records the bill the eBarimt portal shows for an unconfirmed receipt, as if PosAPI had
 * answered with it, then syncs the invoice: a refund or buyer change held meanwhile goes on.
 * Sent twice with the same bill, the second finds it recorded and answers the same.
 */
export const markIssued = async (client: Db, { id, ...bill }: PortalBill) => {
  const [receipt] = await client
    .select()
    .from(ebarimtReceipts)
    .where(eq(ebarimtReceipts.id, id))
    .limit(1)
    .for('update');

  if (!receipt?.invoiceId) throw notFound('Receipt');

  const { invoice } = await invoiceToSync(client, receipt.invoiceId);

  const recorded = receipt.billId === bill.billId && receipt.billDate === bill.billDate;

  if (receipt.status === 'success' && recorded) return { ok: true as const };

  if (receipt.kind !== 'put' || receipt.status !== 'unconfirmed' || receipt.inactiveAt) {
    throw fail(
      'RECEIPT_NOT_UNCONFIRMED',
      'Only an unconfirmed receipt still in force can be recorded as issued',
    );
  }

  const lottery = bill.lottery ?? null;

  await recordAnswer(client, invoice, receipt, {
    ok: true,
    ...bill,
    lottery,
    qrData: null,
    response: { enteredFrom: 'eBarimt portal', id: bill.billId, date: bill.billDate, lottery },
  });
  await recordAudit(client, {
    action: 'ebarimt.receipt_marked_issued',
    targetType: 'ebarimt_receipt',
    targetId: receipt.id,
    targetLabel: invoice.description,
    metadata: { invoiceId: invoice.id, ...bill },
  });
  await queueReceiptSync(client, invoice);

  return { ok: true as const };
};

/**
 * Changes who the invoice's receipt is for, or whether it gets one, then syncs
 * it: an issued receipt is replaced, or returned when it gets none. A company
 * number is checked with the tax office first, so a wrong one fails here.
 * Calls out: outside any scope.
 */
export const setBuyer = async ({
  invoiceId,
  ...change
}: {
  invoiceId: string;
  taxBuyer?: TaxBuyer;
  taxReceipt?: boolean;
}) => {
  const orgId = requestOrgId();

  const { settings } = await withOrg(orgId, (tx) => invoiceToSync(tx, invoiceId));

  if (change.taxBuyer?.companyNo) {
    await findCompany(settings.taxpayerUrl, change.taxBuyer.companyNo);
  }

  return withOrg(orgId, async (tx) => {
    const { invoice } = await invoiceToSync(tx, invoiceId);

    await tx
      .update(paymentInvoices)
      .set({ ...change, updatedAt: sql`now()` })
      .where(eq(paymentInvoices.id, invoice.id));
    await recordAudit(tx, {
      action: 'ebarimt.buyer_changed',
      targetType: 'payment_invoice',
      targetId: invoice.id,
      targetLabel: invoice.description,
      metadata: change,
    });
    await queueReceiptSync(tx, invoice);

    return { ok: true as const };
  });
};
