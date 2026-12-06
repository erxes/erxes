import {
  type Db,
  integrationConnections,
  msdOrders,
  newId,
  paymentInvoices,
  products,
  withOrg,
} from '@erxes/core-db';
import { and, asc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { inOrder } from '~/lib/sequence';
import { logger } from '~/logger';
import { clientOf, connectionsWithSecret } from '~/modules/integrations/connections';
import { msdynamics } from '~/modules/integrations/msdynamics';
import { defineJob } from '~/modules/jobs/jobs';
import { MsdRefused, nothingDone } from './client';
import { buildOrder } from './order';

const log = logger.child({ component: 'msdynamics' });

/**
 * An order pending since before this was cut off (a restart mid-send): a send
 * calls out for at most a minute a request. Unposted, the job takes it again;
 * posted, it reads as failed and waits for a person (`listOrders`).
 */
export const CUT_OFF = sql`now() - interval '5 minutes'`;

const SalesOrderAnswer = z.object({ No: z.string().min(1) });

/** Why a posted order without an answer isn't sent again by itself. */
const MAY_EXIST = (referenceId: string) =>
  `Sent without an answer: Microsoft Dynamics may have made this order (external document No ${referenceId}). Look for it there before sending it again.`;

/** The organisation's Microsoft Dynamics connection: its oldest active one. */
export const msdConnection = (tx: Db) =>
  connectionsWithSecret(
    tx,
    and(
      eq(integrationConnections.key, msdynamics.key),
      eq(integrationConnections.status, 'active'),
    ),
  )
    .orderBy(asc(integrationConnections.createdAt))
    .limit(1)
    .then(([row]) => row);

/** The paid invoice, the gateway it was paid through, its products' codes and the connection's client. */
const readForOrder = async (tx: Db, invoiceId: string) => {
  const [invoice] = await tx
    .select({
      status: paymentInvoices.status,
      referenceId: paymentInvoices.referenceId,
      lines: paymentInvoices.lines,
      gatewayKey: integrationConnections.key,
    })
    .from(paymentInvoices)
    .leftJoin(integrationConnections, eq(integrationConnections.id, paymentInvoices.gatewayId))
    .where(eq(paymentInvoices.id, invoiceId))
    .limit(1);

  if (invoice?.status !== 'paid') return null;

  // Nothing it sells is an item there (a subscription, a booking): no order, no row.
  if (!invoice.lines.some((line) => line.productId)) return null;

  const connection = await msdConnection(tx);

  if (!connection) return null;

  const productIds = [...new Set(invoice.lines.flatMap((line) => line.productId ?? []))];

  const coded = productIds.length
    ? await tx
        .select({ id: products.id, code: products.code })
        .from(products)
        .where(inArray(products.id, productIds))
    : [];

  return {
    invoice,
    codes: new Map(coded.map((product) => [product.id, product.code])),
    connectionId: connection.id,
    client: await clientOf(tx, msdynamics, connection),
  };
};

/**
 * Takes the invoice for this send: its order row, pending. A failed send that
 * made nothing in Microsoft Dynamics, or a pending one cut off before it did,
 * is taken again; anything else (sent, being sent, half made) gives nothing.
 */
const claim = (tx: Db, invoiceId: string, connectionId: string) =>
  tx
    .insert(msdOrders)
    .values({ id: newId(), invoiceId, connectionId })
    .onConflictDoUpdate({
      target: [msdOrders.orgId, msdOrders.invoiceId],
      set: { status: 'pending', connectionId, error: null, updatedAt: sql`now()` },
      setWhere: and(
        isNull(msdOrders.orderNo),
        // Posted and maybe made there: only a person sends it again (resendOrder).
        isNull(msdOrders.postedAt),
        or(
          eq(msdOrders.status, 'failed'),
          and(eq(msdOrders.status, 'pending'), lt(msdOrders.updatedAt, CUT_OFF)),
        ),
      ),
    })
    .returning({ id: msdOrders.id })
    .then(([row]) => row);

type Outcome =
  | { status: 'success'; response: unknown[] }
  | { status: 'failed'; error: string; retry: boolean };

const finish = (orgId: string, id: string, outcome: Outcome) =>
  withOrg(orgId, (tx) =>
    tx
      .update(msdOrders)
      .set(
        outcome.status === 'success'
          ? {
              status: 'success',
              response: outcome.response,
              sentAt: sql`now()`,
              updatedAt: sql`now()`,
            }
          : { status: 'failed', error: outcome.error.slice(0, 500), updatedAt: sql`now()` },
      )
      .where(eq(msdOrders.id, id)),
  );

/**
 * Makes the paid invoice's sales order in Microsoft Dynamics: the order, then
 * its lines one by one. The order's number is kept as soon as it exists, so a
 * line that fails leaves an order a person finishes there, never a second one.
 * Calls out between short scopes: call outside any scope.
 */
const sendOrder = async (orgId: string, invoiceId: string): Promise<Outcome | null> => {
  const read = await withOrg(orgId, (tx) => readForOrder(tx, invoiceId));

  if (!read) return null;

  const claimed = await withOrg(orgId, (tx) => claim(tx, invoiceId, read.connectionId));

  if (!claimed) return null;

  const { client } = read;
  const built = buildOrder(client.keys, read.invoice, read.codes, read.invoice.gatewayKey);

  if (!built.ok) {
    const refused: Outcome = { status: 'failed', error: built.error, retry: false };

    await finish(orgId, claimed.id, refused);

    return refused;
  }

  let orderNo: string | null = null;

  // Kept before the order goes out: from here on the order may exist there
  // without erxes knowing its number, and nothing posts it again by itself.
  await withOrg(orgId, (tx) =>
    tx
      .update(msdOrders)
      .set({ postedAt: sql`now()`, request: built, updatedAt: sql`now()` })
      .where(eq(msdOrders.id, claimed.id)),
  );

  const outcome = await (async (): Promise<Outcome> => {
    try {
      orderNo = SalesOrderAnswer.parse(
        await client.call(client.keys.salesApi, 'POST', built.order),
      ).No;

      const number = orderNo;

      await withOrg(orgId, (tx) =>
        tx
          .update(msdOrders)
          .set({ orderNo: number, updatedAt: sql`now()` })
          .where(eq(msdOrders.id, claimed.id)),
      );

      const response: unknown[] = [];

      await inOrder(built.lines, async (line) => {
        response.push(
          await client.call(client.keys.salesLineApi, 'POST', {
            Document_No: number,
            Type: 'Item',
            No: line.No,
            Quantity: line.Quantity,
            Location_Code: client.keys.locationCode,
          }),
        );
        // Still being sent: a long order isn't taken for a cut-off one.
        await withOrg(orgId, (tx) =>
          tx
            .update(msdOrders)
            .set({ updatedAt: sql`now()` })
            .where(eq(msdOrders.id, claimed.id)),
        );
      });

      return { status: 'success', response };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      if (orderNo === null && nothingDone(error)) {
        // Certainly not made: free it for the job's next try.
        await withOrg(orgId, (tx) =>
          tx.update(msdOrders).set({ postedAt: null }).where(eq(msdOrders.id, claimed.id)),
        );

        // Unreached: worth another try. A refusal waits for a person.
        return { status: 'failed', error: message, retry: !(error instanceof MsdRefused) };
      }

      return {
        status: 'failed',
        error: orderNo === null ? `${MAY_EXIST(read.invoice.referenceId)} ${message}` : message,
        retry: false,
      };
    }
  })();

  await finish(orgId, claimed.id, outcome);

  log[outcome.status === 'success' ? 'info' : 'warn'](
    {
      orgId,
      invoiceId,
      orderNo,
      ...(outcome.status === 'failed' && { error: outcome.error }),
    },
    outcome.status === 'success'
      ? 'Microsoft Dynamics sales order made'
      : 'Microsoft Dynamics did not take a sales order',
  );

  return outcome;
};

/** Sends a paid invoice's sales order; tried again while Microsoft Dynamics doesn't answer. */
export const msdOrderJob = defineJob({
  queue: 'msdynamics.order',
  retry: { attempts: 6, delay: 60, maxDelay: 3600 },
  payload: z.object({ invoiceId: z.string() }),
  async handle(job) {
    const outcome = await sendOrder(job.orgId, job.payload.invoiceId);

    if (outcome?.status === 'failed' && outcome.retry && !job.lastAttempt) {
      throw new Error(
        `Microsoft Dynamics did not answer for invoice ${job.payload.invoiceId}: ${outcome.error}`,
      );
    }
  },
});

/** Queues the paid invoice's sales order, in the caller's transaction, when Microsoft Dynamics is connected. */
export const queueMsdOrder = async (tx: Db, invoice: { orgId: string; id: string }) => {
  if (!(await msdConnection(tx))) return;

  await msdOrderJob.enqueue(tx, { orgId: invoice.orgId, payload: { invoiceId: invoice.id } });
};
