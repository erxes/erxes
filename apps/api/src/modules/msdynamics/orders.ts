import type { CursorQuery, MsdOrder, MsdSyncKind } from '@erxes/core-contract';
import {
  type Db,
  msdOrders,
  msdSyncLogs,
  paymentInvoices,
  requestOrgId,
  users,
} from '@erxes/core-db';
import { desc, eq, getTableColumns, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { keysetPage } from '~/lib/keyset';
import { oneRow } from '~/lib/rows';
import { msdOrderJob } from './sync';

const selectOrders = (client: Db) =>
  client
    .select({
      id: msdOrders.id,
      invoiceId: msdOrders.invoiceId,
      referenceType: paymentInvoices.referenceType,
      referenceId: paymentInvoices.referenceId,
      amount: paymentInvoices.amount,
      currency: paymentInvoices.currency,
      paidAt: paymentInvoices.paidAt,
      status: msdOrders.status,
      orderNo: msdOrders.orderNo,
      error: msdOrders.error,
      mayExist: sql<boolean>`(${msdOrders.status} = 'failed' and ${msdOrders.orderNo} is null and ${msdOrders.postedAt} is not null)`,
      sentAt: msdOrders.sentAt,
      createdAt: msdOrders.createdAt,
    })
    .from(msdOrders)
    .innerJoin(paymentInvoices, eq(paymentInvoices.id, msdOrders.invoiceId));

/** The sales orders paid invoices became, newest first, by state. */
export const listOrders = (client: Db, query: CursorQuery & { status?: MsdOrder['status'] }) =>
  keysetPage(
    client,
    { table: msdOrders, id: msdOrders.id, createdAt: msdOrders.createdAt },
    query.status ? eq(msdOrders.status, query.status) : undefined,
    query,
    (where, orderBy, limit) =>
      selectOrders(client)
        .where(where)
        .orderBy(...orderBy, desc(msdOrders.id))
        .limit(limit),
  );

/**
 * Queues a failed order to be sent again; the job takes it as it takes a new
 * one. 409 NOT_FAILED when it isn't failed, Microsoft Dynamics made the order
 * and only lines failed (a person finishes it there), or it was sent without an
 * answer and may be there (`confirmed`: someone looked and it isn't).
 */
export const resendOrder = async (client: Db, invoiceId: string, confirmed = false) => {
  const order = oneRow(
    await selectOrders(client).where(eq(msdOrders.invoiceId, invoiceId)).limit(1),
  );

  if (order.status !== 'failed') throw fail('NOT_FAILED', 'Only a failed order is sent again');

  if (order.orderNo) {
    throw fail(
      'NOT_FAILED',
      `Microsoft Dynamics made order ${order.orderNo}; finish its lines there`,
    );
  }

  if (order.mayExist && !confirmed) {
    throw fail(
      'NOT_FAILED',
      'It may already be in Microsoft Dynamics: look for it there, then confirm to send it again',
    );
  }

  // Looked for and not there: free it for the job.
  await client
    .update(msdOrders)
    .set({ postedAt: null, updatedAt: sql`now()` })
    .where(eq(msdOrders.invoiceId, invoiceId));
  await msdOrderJob.enqueue(client, { orgId: requestOrgId(), payload: { invoiceId } });

  return order;
};

/** The syncs run from the check pages, newest first, with who ran them. */
export const listSyncLogs = (client: Db, query: CursorQuery & { kind?: MsdSyncKind }) =>
  keysetPage(
    client,
    { table: msdSyncLogs, id: msdSyncLogs.id, createdAt: msdSyncLogs.createdAt },
    query.kind ? eq(msdSyncLogs.kind, query.kind) : undefined,
    query,
    (where, orderBy, limit) =>
      client
        .select({
          ...getTableColumns(msdSyncLogs),
          // The member's name, else their email.
          memberName: sql<string | null>`coalesce(${users.fullName}, ${users.email})`,
        })
        .from(msdSyncLogs)
        .leftJoin(users, eq(users.id, msdSyncLogs.createdBy))
        .where(where)
        .orderBy(...orderBy, desc(msdSyncLogs.id))
        .limit(limit),
  );
