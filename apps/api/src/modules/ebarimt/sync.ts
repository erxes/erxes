import { type Db, ebarimtReceipts, newId, paymentInvoices, withOrg } from '@erxes/core-db';
import { and, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ORPCError } from '@orpc/server';
import { logger } from '~/logger';
import { publishCoreEvents } from '~/modules/events/events.service';
import { defineJob } from '~/modules/jobs/jobs';
import { type Buyer, type BuiltReceipt, buildReceipt, linesFor, paymentsFor } from './build';
import {
  activeReceipt,
  configOf,
  configOff,
  keptAmount,
  readForSync,
  type ReceiptRow,
} from './plan';
import { deleteReceipt, findCompany, putReceipt } from './posapi';
import { answerable, heldReceipt, noteWaiting } from './unconfirmed';

const log = logger.child({ component: 'ebarimt' });

/** Thrown while another sync holds the invoice: the job runs again later. */
class InvoiceBusy extends Error {
  constructor() {
    super('another eBarimt sync holds this invoice');
  }
}

type Plan =
  | { kind: 'return'; previous: ReceiptRow }
  | { kind: 'put'; previous: ReceiptRow | null; buyer: Buyer; built: BuiltReceipt }
  | { kind: 'failed'; previous: ReceiptRow | null; buyer: Buyer; error: string };

const person = (consumerNo: string | null): Buyer => ({
  type: 'B2C_RECEIPT',
  customerTin: null,
  customerName: null,
  consumerNo,
});

/**
 * Who the receipt is for: a company the tax office knows (asked at the config's lookup), or a
 * person. Calls out.
 */
const buyerOf = async (
  taxpayerUrl: string,
  taxBuyer: { companyNo?: string; consumerNo?: string } | null,
) => {
  if (!taxBuyer?.companyNo) return person(taxBuyer?.consumerNo ?? null);

  const company = await findCompany(taxpayerUrl, taxBuyer.companyNo);

  return {
    type: 'B2B_RECEIPT' as const,
    customerTin: company.tin,
    customerName: company.name,
    consumerNo: null,
  };
};

const sameBuyer = (receipt: ReceiptRow, buyer: Buyer) =>
  receipt.buyerType === buyer.type &&
  receipt.customerTin === buyer.customerTin &&
  receipt.consumerNo === buyer.consumerNo;

type Read = NonNullable<Awaited<ReturnType<typeof readForSync>>>;

/** What the invoice's receipt should become; null: it is right as it is. Calls out (the tax office). */
const planFor = async (read: Read) => {
  const { invoice, settings, active } = read;
  // An invoice that gets no receipt keeps nothing to issue one for: an issued one is returned.
  const kept = invoice.taxReceipt ? keptAmount(invoice) : 0;

  if (kept <= 0) return active ? ({ kind: 'return', previous: active } satisfies Plan) : null;

  let buyer: Buyer;

  try {
    buyer = await buyerOf(settings.taxpayerUrl, invoice.taxBuyer);
  } catch (error) {
    if (!(error instanceof ORPCError && error.code === 'COMPANY_NOT_FOUND')) throw error;

    return {
      kind: 'failed',
      previous: active,
      buyer: person(null),
      error: error.message,
    } satisfies Plan;
  }

  const built = buildReceipt({
    lines: linesFor(invoice, kept),
    settings,
    products: read.products,
    buyer,
    paidAt: invoice.paidAt ?? invoice.createdAt,
    inactiveId: active?.billId ?? null,
    payments: paymentsFor(invoice, kept),
  });

  if (!built) return active ? ({ kind: 'return', previous: active } satisfies Plan) : null;

  if (active && active.totalAmount === built.totals.totalAmount && sameBuyer(active, buyer)) {
    return null;
  }

  return { kind: 'put', previous: active, buyer, built } satisfies Plan;
};

/** Whether the invoice now wants another receipt than the unconfirmed one it holds. */
const wantsOther = (held: ReceiptRow, plan: Plan | null, read: Read) => {
  if (!plan) return (read.invoice.taxReceipt ? keptAmount(read.invoice) : 0) !== held.totalAmount;

  return (
    plan.kind !== 'put' ||
    plan.built.totals.totalAmount !== held.totalAmount ||
    !sameBuyer(held, plan.buyer)
  );
};

const buyerColumns = (buyer: Buyer) => ({
  buyerType: buyer.type,
  customerTin: buyer.customerTin,
  customerName: buyer.customerName,
  consumerNo: buyer.consumerNo,
});

/** What the receipt row starts as, for the plan. */
const rowOf = (plan: Plan) => {
  if (plan.kind === 'return') {
    const { previous } = plan;

    return {
      kind: 'return' as const,
      buyerType: previous.buyerType,
      customerTin: previous.customerTin,
      customerName: previous.customerName,
      consumerNo: previous.consumerNo,
      totalAmount: previous.totalAmount,
      totalVat: previous.totalVat,
      totalCityTax: previous.totalCityTax,
      request: { id: previous.billId, date: previous.billDate },
    };
  }

  return {
    kind: 'put' as const,
    ...buyerColumns(plan.buyer),
    ...(plan.kind === 'put' && { ...plan.built.totals, request: plan.built.request }),
  };
};

/**
 * Takes the invoice for this sync: a pending receipt row, one per invoice
 * (a unique index; `heldReceipt` frees one a crash left). Throws InvoiceBusy
 * when another sync holds it or the issued receipt changed since it was read.
 * With `refused`, the row is stored as failed with it instead, and nothing is sent.
 */
const claim = async (
  tx: Db,
  invoiceId: string,
  settingsId: string,
  plan: Plan,
  refused: string | null,
) => {
  // Staff resolving the invoice's unconfirmed receipt take this lock too: the check and the insert
  // below see what they did, never half of it.
  await tx
    .select({ id: paymentInvoices.id })
    .from(paymentInvoices)
    .where(eq(paymentInvoices.id, invoiceId))
    .for('no key update');

  if ((await activeReceipt(tx, invoiceId))?.id !== (plan.previous?.id ?? undefined)) {
    throw new InvoiceBusy();
  }

  const [row] = await tx
    .insert(ebarimtReceipts)
    .values({
      id: newId(),
      invoiceId,
      settingsId,
      previousId: plan.previous?.id ?? null,
      ...rowOf(plan),
      ...(refused !== null && { status: 'failed' as const, error: refused }),
    })
    .onConflictDoNothing()
    .returning();

  if (!row) throw new InvoiceBusy();

  // Earlier failed tries at the same change give way to this one.
  await tx
    .delete(ebarimtReceipts)
    .where(
      and(
        eq(ebarimtReceipts.invoiceId, invoiceId),
        eq(ebarimtReceipts.kind, row.kind),
        eq(ebarimtReceipts.status, 'failed'),
        sql`${ebarimtReceipts.previousId} is not distinct from ${row.previousId}`,
        ne(ebarimtReceipts.id, row.id),
      ),
    );

  return row;
};

/** Why the receipt is kept as failed without asking PosAPI; null: it is sent. */
const refusalOf = (read: Pick<Read, 'off' | 'settings'>, plan: Plan) => {
  if (plan.kind === 'failed') return plan.error;

  if (read.off) return configOff(read.settings);

  // A receipt recorded without its bill (before PosAPI's answers had to name one) can't be
  // returned through PosAPI: the return fails rather than pass for done.
  if (plan.kind === 'return' && !(plan.previous.billId && plan.previous.billDate)) {
    return 'The receipt names no eBarimt bill to return: return it on the eBarimt portal';
  }

  return null;
};

/** Sends the claimed receipt to PosAPI. */
const send = async (posApiUrl: string, plan: Plan) => {
  if (plan.kind === 'return') {
    const { billId, billDate } = plan.previous;

    const error =
      billId && billDate ? await deleteReceipt(posApiUrl, { id: billId, date: billDate }) : null;

    return error
      ? { ok: false as const, error, response: null, unconfirmed: false }
      : { ok: true as const, response: null };
  }

  if (plan.kind === 'failed') return null;

  return putReceipt(posApiUrl, plan.built.request);
};

/**
 * Records PosAPI's answer, or what staff read off the eBarimt portal for an unconfirmed one;
 * a success makes the receipt it replaced or returned inactive. Only onto the receipt as it was
 * read, or as what a sync took it for meanwhile (a call past five minutes): an unconfirmed put, or,
 * for a success, a failed return no newer receipt followed, whose invoice is then synced again.
 * Null when staff resolved it first, whose record stands.
 */
export const recordAnswer = async (
  tx: Db,
  invoice: { id: string; source: string; referenceType: string; referenceId: string },
  receipt: ReceiptRow,
  answer: NonNullable<Awaited<ReturnType<typeof send>>>,
) => {
  const issued = answer.ok && 'billId' in answer ? answer : null;

  const [before] = await tx
    .select({ status: ebarimtReceipts.status })
    .from(ebarimtReceipts)
    .where(eq(ebarimtReceipts.id, receipt.id))
    .for('update');

  const [row] = await tx
    .update(ebarimtReceipts)
    .set({
      status: answer.ok ? 'success' : answer.unconfirmed ? 'unconfirmed' : 'failed',
      error: answer.ok ? null : answer.error.slice(0, 500),
      response: answer.response,
      billId: issued?.billId,
      billDate: issued?.billDate,
      lottery: issued?.lottery,
      qrData: issued?.qrData,
      updatedAt: sql`now()`,
    })
    .where(answerable(tx, invoice.id, receipt, answer.ok))
    .returning();

  if (!row) return null;

  if (answer.ok && receipt.previousId) {
    await tx
      .update(ebarimtReceipts)
      .set({ inactiveAt: sql`now()`, updatedAt: sql`now()` })
      .where(eq(ebarimtReceipts.id, receipt.previousId));
  }

  if (answer.ok && receipt.kind === 'return') {
    await tx
      .update(ebarimtReceipts)
      .set({ inactiveAt: sql`now()` })
      .where(eq(ebarimtReceipts.id, receipt.id));

    // A return a sync had taken as failed: syncs since then relied on the receipt it took out.
    if (before?.status !== receipt.status) {
      await queueReceiptSync(tx, { orgId: row.orgId, id: invoice.id });
    }
  }

  if (issued) {
    await publishCoreEvents(tx, {
      type: 'core.ebarimt.receipt_issued',
      entityType: 'ebarimt_receipt',
      entityId: row.id,
      payload: {
        receiptId: row.id,
        invoiceId: invoice.id,
        source: invoice.source,
        billId: row.billId,
        billDate: row.billDate,
        lottery: row.lottery,
        buyerType: row.buyerType,
        customerTin: row.customerTin,
        customerName: row.customerName,
        totalAmount: row.totalAmount,
        totalVat: row.totalVat,
        totalCityTax: row.totalCityTax,
        previousId: row.previousId,
        referenceType: invoice.referenceType,
        referenceId: invoice.referenceId,
      },
    });
  }

  return row;
};

/**
 * Brings an invoice's receipt in line with the invoice: issues one for a paid
 * invoice, replaces it after a partial refund or a new buyer, returns it once
 * all is refunded. PosAPI is called between short scopes. Call outside any scope.
 */
const syncReceipt = async (orgId: string, invoiceId: string) => {
  const read = await withOrg(orgId, (tx) => readForSync(tx, invoiceId));

  if (!read) return null;

  const held = await withOrg(orgId, (tx) => heldReceipt(tx, invoiceId));
  const plan = await planFor(read);

  if (held) {
    if (wantsOther(held, plan, read)) await withOrg(orgId, (tx) => noteWaiting(tx, held));
    log.info({ orgId, invoiceId, receiptId: held.id }, 'eBarimt receipt waits for staff');

    return null;
  }

  if (!plan) return null;

  const refused = refusalOf(read, plan);

  const receipt = await withOrg(orgId, (tx) =>
    claim(tx, invoiceId, read.settings.id, plan, refused),
  );

  if (refused !== null) return { receipt, retry: false };

  const answer = await send(read.settings.posApiUrl, plan);

  if (!answer) return { receipt, retry: false };

  const recorded = await withOrg(orgId, (tx) => recordAnswer(tx, read.invoice, receipt, answer));

  if (!recorded) {
    log.warn(
      { orgId, invoiceId, receiptId: receipt.id, answer: answer.response },
      'PosAPI answered for an eBarimt receipt staff had already resolved; their record stands',
    );

    return { receipt, retry: false };
  }

  log[answer.ok ? 'info' : 'warn'](
    { orgId, invoiceId, receiptId: receipt.id, kind: receipt.kind, error: recorded.error },
    answer.ok ? 'eBarimt receipt sent' : 'PosAPI refused or did not confirm an eBarimt receipt',
  );

  // PosAPI never got it (unreachable): worth another try. A refusal waits for a fix, an
  // unconfirmed receipt for staff.
  return {
    receipt: recorded,
    retry: !answer.ok && !answer.unconfirmed && answer.response === null,
  };
};

/** Syncs an invoice's receipt; tried again while another sync holds the invoice or PosAPI is down. */
export const ebarimtSyncJob = defineJob({
  queue: 'ebarimt.sync',
  retry: { attempts: 6, delay: 30, maxDelay: 1800 },
  payload: z.object({ invoiceId: z.string() }),
  async handle(job) {
    const synced = await syncReceipt(job.orgId, job.payload.invoiceId);

    if (synced?.retry && !job.lastAttempt) {
      throw new Error(
        `PosAPI did not answer for receipt ${synced.receipt.id}: ${synced.receipt.error}`,
      );
    }
  },
});

/**
 * Queues a sync of the invoice's receipt, in the caller's transaction, when
 * eBarimt is set up: the sync picks the invoice's config, and keeps a receipt it can't send
 * because that config is off as failed. Each change queues its own sync; they run one at a time
 * per invoice (the pending receipt).
 */
export const queueReceiptSync = async (tx: Db, invoice: { orgId: string; id: string }) => {
  if (!(await configOf(tx))) return;

  await ebarimtSyncJob.enqueue(tx, { orgId: invoice.orgId, payload: { invoiceId: invoice.id } });
};
