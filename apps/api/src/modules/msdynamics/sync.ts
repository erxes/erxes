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
import { MsdRefused } from './client';
import { buildOrder } from './order';

const log = logger.child({ component: 'msdynamics' });

/** An order pending this long was cut off before Microsoft Dynamics made it: it frees the invoice. */
const STUCK = sql`now() - interval '5 minutes'`;

const SalesOrderAnswer = z.object({ No: z.string().min(1) });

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
        or(
          eq(msdOrders.status, 'failed'),
          and(eq(msdOrders.status, 'pending'), lt(msdOrders.updatedAt, STUCK)),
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

  const outcome = await (async (): Promise<Outcome> => {
    try {
      orderNo = SalesOrderAnswer.parse(
        await client.call(client.keys.salesApi, 'POST', built.order),
      ).No;

      const number = orderNo;

      await withOrg(orgId, (tx) =>
        tx
          .update(msdOrders)
          .set({ orderNo: number, request: built, updatedAt: sql`now()` })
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
      });

      return { status: 'success', response };
    } catch (error) {
      return {
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
        // No answer and nothing made yet: worth another try. A refusal or a half-made order waits for a person.
        retry: !(error instanceof MsdRefused) && orderNo === null,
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
