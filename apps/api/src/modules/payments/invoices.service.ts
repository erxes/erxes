import type { CursorQuery, Invoice, InvoiceLineInput, TaxBuyer } from '@erxes/core-contract';
import {
  caller,
  type Db,
  newId,
  paymentInvoices,
  requestOrgId,
  sourceOf,
  withOrg,
} from '@erxes/core-db';
import { and, desc, eq, sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { keysetPage } from '~/lib/keyset';
import { logger } from '~/logger';
import { appLink } from '~/modules/email/email';
import { publishCoreEvents } from '~/modules/events/events.service';
import { test } from '~/modules/integrations/gateways/test';
import {
  type CreateInvoiceInput,
  GatewayError,
  type GatewayInvoice,
} from '@erxes/plugin-sdk/integrations';
import { getOrganization } from '~/modules/organizations/organizations.service';
import { gatewayAt, type GatewayRow, resolveGateway } from './gateways.service';
import { resolveInvoiceLines } from './invoiceLines';
import { ebarimtIdOf } from './taxConfig';
import { queueCancelledCheck, queueCheck } from './invoiceChecks';
import {
  callbackSignature,
  eventPayload,
  gatewayAmount,
  invoiceWithGateway,
  refresh,
  selectInvoices,
  shownInvoice,
} from './invoiceState';

const log = logger.child({ component: 'payments' });

/** The caller's invoice its dedupe key already made, or null. */
export const invoiceByDedupeKey = async (client: Db, dedupeKey: string) => {
  const [existing] = await selectInvoices(client)
    .where(
      and(eq(paymentInvoices.source, sourceOf(caller())), eq(paymentInvoices.dedupeKey, dedupeKey)),
    )
    .limit(1);

  return existing ?? null;
};

interface InvoiceInput {
  gatewayId?: string;
  amount: number;
  /** The organisation's unless given. */
  currency?: string;
  description: string;
  referenceType: string;
  referenceId: string;
  referenceNumber?: string;
  expiresInMinutes: number;
  dedupeKey?: string;
  metadata?: Record<string, unknown>;
  lines?: InvoiceLineInput[];
  taxBuyer?: TaxBuyer;
  taxReceipt?: boolean;
  ebarimtId?: string;
  payerPhone?: string;
  payerEmail?: string;
  returnUrl?: string;
  /** What loyalty points the caller spent paid of `amount`; the gateway takes the rest. */
  pointsAmount?: number;
}

/** The gateway's invoice; a refusal (a payer it can't bill, an amount it won't take) is a 400. */
const openAtGateway = async (gateway: GatewayRow, input: CreateInvoiceInput) => {
  try {
    const { payments, client } = await gatewayAt(gateway);

    return await payments.createInvoice(client, input);
  } catch (error) {
    if (!(error instanceof GatewayError)) throw error;

    throw fail('GATEWAY_REFUSED', error.message);
  }
};

/** Withdraws the invoice from its gateway, best effort. */
const withdraw = (gateway: GatewayRow, id: string, invoice: GatewayInvoice) =>
  gatewayAt(gateway)
    .then(({ payments, client }) => payments.cancel(client, invoice))
    .catch((error: unknown) =>
      log.warn({ invoice: id, err: error }, 'gateway could not cancel the invoice'),
    );

/** Whether the invoice may be stored; when that can't be read either, it may be, so it is kept. */
const mayBeStored = (orgId: string, id: string) =>
  withOrg(orgId, (tx) =>
    tx
      .select({ id: paymentInvoices.id })
      .from(paymentInvoices)
      .where(eq(paymentInvoices.id, id))
      .limit(1),
  ).then(
    (rows) => rows.length > 0,
    (error: unknown) => {
      log.warn({ invoice: id, err: error }, 'could not read whether the invoice was stored');

      return true;
    },
  );

/** What creating an invoice needs before asking the gateway, or the invoice its dedupe key already made. */
const prepareInvoice = (orgId: string, input: InvoiceInput) =>
  withOrg(orgId, async (tx) => {
    const existing = input.dedupeKey ? await invoiceByDedupeKey(tx, input.dedupeKey) : null;

    if (existing) return { existing };

    const lines = await resolveInvoiceLines(tx, input.amount, input.lines ?? []);
    const currency = input.currency ?? (await getOrganization(tx)).currency;
    const ebarimtId = await ebarimtIdOf(tx, { ...input, currency });
    const gateway = await resolveGateway(tx, currency, input.gatewayId);
    const id = newId();
    // Signed in the path: some gateways (WeChat Pay) take no query in a callback address.
    const path = `/core/v1/payments/callback/${id}/${callbackSignature(id)}`;

    return { gateway, id, lines, ebarimtId, currency, callbackUrl: await appLink(tx, path) };
  });

/**
 * Opens an invoice with the gateway, then stores it. The gateway is asked
 * between two short scopes; two calls at once with one dedupe key both get
 * the invoice stored first, and the other's is withdrawn from the gateway, as
 * is one that could not be stored. Call it outside any scope. Of an invoice points
 * paid part of (`pointsAmount`), the gateway collects the rest.
 */
export const createInvoice = async (input: InvoiceInput) => {
  const orgId = requestOrgId();
  const prepared = await prepareInvoice(orgId, input);

  if (prepared.existing) return prepared.existing;

  const { gateway, id, lines, ebarimtId, currency, callbackUrl } = prepared;
  const pointsAmount = input.pointsAmount ?? null;

  const amount = gatewayAmount({ amount: input.amount, pointsAmount });

  const created = await openAtGateway(gateway, {
    invoiceId: id,
    amount,
    currency,
    description: input.description,
    callbackUrl,
    returnUrl: `${callbackUrl}/return`,
    payerPhone: input.payerPhone,
    payerEmail: input.payerEmail,
  });

  // The payer's part and the driver's own state; only the payer's part is shown.
  const payment = { ...created.state, ...created.payment, returnUrl: input.returnUrl };

  const unstored = () =>
    withdraw(gateway, id, {
      gatewayInvoiceId: created.gatewayInvoiceId,
      amount,
      state: payment,
    });

  const invoice = await withOrg(orgId, async (tx) => {
    const [row] = await tx
      .insert(paymentInvoices)
      .values({
        id,
        gatewayId: gateway.id,
        source: sourceOf(caller()),
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        referenceNumber: input.referenceNumber ?? null,
        amount: input.amount,
        pointsAmount,
        currency,
        description: input.description,
        gatewayInvoiceId: created.gatewayInvoiceId,
        payment,
        expiresAt: sql`now() + make_interval(mins => ${input.expiresInMinutes})`,
        dedupeKey: input.dedupeKey ?? null,
        metadata: input.metadata ?? {},
        lines,
        taxBuyer: input.taxBuyer ?? null,
        taxReceipt: input.taxReceipt ?? true,
        ebarimtId,
      })
      .onConflictDoNothing()
      .returning();

    if (!row) {
      const first = input.dedupeKey ? await invoiceByDedupeKey(tx, input.dedupeKey) : null;

      if (!first) throw new Error(`invoice ${id} was neither stored nor found`);

      return first;
    }

    await publishCoreEvents(tx, {
      type: 'core.payment.created',
      entityType: 'payment_invoice',
      entityId: row.id,
      payload: eventPayload(row),
    });
    await queueCheck(tx, row, 0);

    return shownInvoice(tx, row.id);
  }).catch(async (error: unknown) => {
    // The connection may have dropped after the commit: withdraw it only when surely not stored.
    if (!(await mayBeStored(orgId, id))) await unstored();

    throw error;
  });

  if (invoice.id !== id) await unstored();

  return invoice;
};

/**
 * The invoice, refreshed with its gateway. Plugins see their own invoices,
 * and read those with a line for them (`reader`); only the owner changes one.
 */
const visibleInvoice = async (id: string, access: 'owner' | 'reader') => {
  const orgId = requestOrgId();
  const who = caller();
  const { invoice } = await withOrg(orgId, (tx) => invoiceWithGateway(tx, id));

  if (
    who.type === 'plugin' &&
    invoice.source !== who.plugin &&
    !(access === 'reader' && invoice.lines.some((line) => line.plugin === who.plugin))
  )
    throw notFound('Invoice');

  return refresh(orgId, id);
};

export const getInvoice = async (id: string) => {
  await visibleInvoice(id, 'reader');

  return withOrg(requestOrgId(), (tx) => shownInvoice(tx, id));
};

/**
 * Cancels a pending invoice with the gateway (best effort), then here. A payment
 * the payer still makes is recorded when the gateway calls back (`refresh`), or when
 * core asks it again (`queueCancelledCheck`).
 * Call it outside any scope.
 */
export const cancelInvoice = async (id: string) => {
  const { invoice, gateway } = await visibleInvoice(id, 'owner');

  // A payment recorded outside a gateway is paid from the start, so it never gets here.
  if (invoice.status !== 'pending' || !gateway) {
    throw fail('NOT_PENDING', `The invoice is ${invoice.status}`);
  }

  await withdraw(gateway, id, {
    gatewayInvoiceId: invoice.gatewayInvoiceId ?? '',
    amount: gatewayAmount(invoice),
    state: invoice.payment,
  });

  return withOrg(requestOrgId(), async (tx) => {
    const [cancelled] = await tx
      .update(paymentInvoices)
      .set({ status: 'cancelled', updatedAt: sql`now()` })
      .where(and(eq(paymentInvoices.id, id), eq(paymentInvoices.status, 'pending')))
      .returning();

    if (cancelled) {
      await publishCoreEvents(tx, {
        type: 'core.payment.cancelled',
        entityType: 'payment_invoice',
        entityId: id,
        payload: eventPayload(invoice),
      });
      await queueCancelledCheck(tx, cancelled, 0);
    }

    return shownInvoice(tx, id);
  });
};

export const listInvoices = async (
  client: Db,
  query: CursorQuery & { status?: Invoice['status']; source?: string; referenceId?: string },
) => {
  return keysetPage(
    client,
    {
      table: paymentInvoices,
      id: paymentInvoices.id,
      createdAt: paymentInvoices.createdAt,

      countCap: 10_000,
    },
    and(
      query.status ? eq(paymentInvoices.status, query.status) : undefined,
      query.source ? eq(paymentInvoices.source, query.source) : undefined,
      query.referenceId ? eq(paymentInvoices.referenceId, query.referenceId) : undefined,
    ),
    query,
    (where, orderBy, limit) =>
      selectInvoices(client)
        .where(where)
        .orderBy(...orderBy, desc(paymentInvoices.id))
        .limit(limit),
  );
};

/**
 * Test gateway only: the payer "pays" and the gateway calls back, so an invoice
 * cancelled or expired meanwhile is paid too, as with a real gateway. Call it
 * outside any scope.
 */
export const payTestInvoice = async (id: string) => {
  const orgId = requestOrgId();

  await withOrg(orgId, async (tx) => {
    const { gateway } = await invoiceWithGateway(tx, id);

    if (gateway?.key !== test.key)
      throw fail('NOT_TEST', 'Only invoices of the test gateway can be paid this way');

    await tx
      .update(paymentInvoices)
      .set({ payment: sql`${paymentInvoices.payment} || '{"testPaid": true}'::jsonb` })
      .where(eq(paymentInvoices.id, id));
  });

  await refresh(orgId, id, {});

  return withOrg(orgId, (tx) => shownInvoice(tx, id));
};
