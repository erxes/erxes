import { type Db, ebarimtReceipts } from '@erxes/core-db';
import { and, desc, eq, gt, isNull, lt, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { notConfirmed } from './posapi';

// A put PosAPI may have issued without saying so is `unconfirmed`: sending it again could bill the
// sale twice, so the invoice's receipt waits until staff check the eBarimt portal and send it again.

/** A receipt pending this long was cut off mid-call: it no longer holds the invoice. */
const STUCK = sql`now() - interval '5 minutes'`;

const WAITS = 'The invoice changed since; its receipt waits until this one is resolved.';

/** Another receipt of the same invoice, in a query about one. */
const newer = alias(ebarimtReceipts, 'newer');

/**
 * Where an answer may still land: the receipt as the sync read it, or as what a sync took it for
 * while the call ran past five minutes. A put taken as cut off and still unresolved takes any
 * answer; a return taken as failed takes a success (PosAPI did cancel the bill) unless a newer
 * receipt for the invoice came since. Not once staff resolved it, or it was made inactive.
 */
export const answerable = (
  tx: Db,
  invoiceId: string,
  receipt: Pick<typeof ebarimtReceipts.$inferSelect, 'id' | 'status'>,
  ok: boolean,
) => {
  const superseded = tx
    .select({ id: newer.id })
    .from(newer)
    .where(and(eq(newer.invoiceId, invoiceId), gt(newer.createdAt, ebarimtReceipts.createdAt)));

  return and(
    eq(ebarimtReceipts.id, receipt.id),
    isNull(ebarimtReceipts.inactiveAt),
    or(
      eq(ebarimtReceipts.status, receipt.status),
      and(eq(ebarimtReceipts.kind, 'put'), eq(ebarimtReceipts.status, 'unconfirmed')),
      ok
        ? and(
            eq(ebarimtReceipts.kind, 'return'),
            eq(ebarimtReceipts.status, 'failed'),
            notExists(superseded),
          )
        : undefined,
    ),
  );
};

/**
 * Settles what a crash left pending: a put PosAPI may have got is unconfirmed, a return is failed
 * and goes again.
 */
const settleStuck = async (tx: Db, invoiceId: string) => {
  const stuck = (kind: 'put' | 'return') =>
    and(
      eq(ebarimtReceipts.invoiceId, invoiceId),
      eq(ebarimtReceipts.kind, kind),
      eq(ebarimtReceipts.status, 'pending'),
      lt(ebarimtReceipts.updatedAt, STUCK),
    );

  await tx
    .update(ebarimtReceipts)
    .set({
      status: 'unconfirmed',
      error: notConfirmed('the send was cut off'),
      updatedAt: sql`now()`,
    })
    .where(stuck('put'));
  await tx
    .update(ebarimtReceipts)
    .set({ status: 'failed', error: 'Interrupted before PosAPI answered', updatedAt: sql`now()` })
    .where(stuck('return'));
};

/** Unconfirmed puts staff haven't set aside yet (the pending key lets an invoice have one). */
const unresolved = and(
  eq(ebarimtReceipts.kind, 'put'),
  eq(ebarimtReceipts.status, 'unconfirmed'),
  isNull(ebarimtReceipts.inactiveAt),
);

/** The invoice's unconfirmed receipt staff haven't resolved yet: while there is one, nothing is sent. */
export const heldReceipt = async (tx: Db, invoiceId: string) => {
  await settleStuck(tx, invoiceId);

  const [row] = await tx
    .select()
    .from(ebarimtReceipts)
    .where(and(eq(ebarimtReceipts.invoiceId, invoiceId), unresolved))
    .orderBy(desc(ebarimtReceipts.createdAt))
    .limit(1);

  return row ?? null;
};

/** How many unconfirmed receipts wait for staff to check the eBarimt portal. */
export const countUnresolved = (tx: Db) => tx.$count(ebarimtReceipts, unresolved);

/**
 * Tells staff, on the held receipt, that the invoice wants a different one once it is resolved;
 * not once they have (meanwhile), so a resolved receipt keeps no stale error.
 */
export const noteWaiting = async (tx: Db, held: { id: string; error: string | null }) => {
  if (held.error?.startsWith(WAITS)) return;

  await tx
    .update(ebarimtReceipts)
    .set({ error: `${WAITS} ${held.error ?? ''}`.trim().slice(0, 500), updatedAt: sql`now()` })
    .where(and(eq(ebarimtReceipts.id, held.id), unresolved));
};
