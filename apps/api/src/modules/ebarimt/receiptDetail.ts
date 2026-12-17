import { type Db, ebarimtReceipts, ebarimtSettings } from '@erxes/core-db';
import { desc, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { notFound } from '~/http/errors';
import { linesOfRequest } from './print';
import { ownSource, selectReceipts } from './receiptList';

/** Tögrög as PosAPI got them, in the smallest unit the receipt keeps. */
const toMinor = (tugrik: number) => Math.round(tugrik * 100);

const PosApiPayments = z.object({
  payments: z.array(z.object({ code: z.string(), paidAmount: z.number() })),
});

/** The payments of what was sent to PosAPI; none when it isn't PosAPI's shape. */
const paymentsOfRequest = (request: unknown) =>
  (PosApiPayments.safeParse(request).data?.payments ?? []).map((payment) => ({
    code: payment.code,
    paidAmount: toMinor(payment.paidAmount),
  }));

const configName = async (client: Db, id: string | null) => {
  if (!id) return null;

  const [config] = await client
    .select({ name: ebarimtSettings.name })
    .from(ebarimtSettings)
    .where(eq(ebarimtSettings.id, id))
    .limit(1);

  return config?.name ?? null;
};

/**
 * One receipt with its lines and payments as PosAPI got them, its config's name and the receipts
 * linked to it. A plugin reads only its own invoices' receipts and those it recorded. 404.
 */
export const receiptDetail = async (client: Db, id: string) => {
  const [receipt] = await selectReceipts(client).where(eq(ebarimtReceipts.id, id)).limit(1);
  const source = ownSource();

  if (!receipt || (source && receipt.source !== source)) throw notFound('Receipt');

  const linked = await selectReceipts(client)
    .where(
      or(
        eq(ebarimtReceipts.previousId, receipt.id),
        receipt.previousId ? eq(ebarimtReceipts.id, receipt.previousId) : undefined,
      ),
    )
    .orderBy(desc(ebarimtReceipts.createdAt), desc(ebarimtReceipts.id))
    .limit(20);

  return {
    ...receipt,
    lines: linesOfRequest(receipt.request).map((line) => ({
      name: line.name,
      barCode: line.barCode || null,
      measureUnit: line.measureUnit || null,
      qty: line.qty,
      unitPrice: toMinor(line.unitPrice),
      totalVat: toMinor(line.totalVAT ?? 0),
      totalCityTax: toMinor(line.totalCityTax ?? 0),
      totalAmount: toMinor(line.totalAmount),
    })),
    payments: paymentsOfRequest(receipt.request),
    configName: await configName(client, receipt.settingsId),
    linked,
  };
};
