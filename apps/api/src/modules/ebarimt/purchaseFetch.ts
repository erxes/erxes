import { TZDate } from '@date-fns/tz';
import { type Db, ebarimtPurchaseLinks, ebarimtPurchases, newId, withOrg } from '@erxes/core-db';
import { EBARIMT_TIME_ZONE } from '@erxes/core-db/enums';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { inOrder } from '~/lib/sequence';
import { logger } from '~/logger';
import { describeError, defineJob } from '~/modules/jobs/jobs';
import { readSecret } from '~/modules/secrets/vault';
import { type PortalPurchase, purchaseList, signIn } from './itc';

const log = logger.child({ component: 'ebarimt-purchases' });

/** Rows per insert: 14 columns each stay far below Postgres' 65 535 parameters. */
const BATCH = 1000;

/** What a link's secret holds: the eBarimt user's password and the tax office's API key. */
export const LinkSecret = z.object({ password: z.string(), apiKey: z.string() });

export const linkOf = async (client: Db, settingsId: string) => {
  const [row] = await client
    .select()
    .from(ebarimtPurchaseLinks)
    .where(eq(ebarimtPurchaseLinks.settingsId, settingsId))
    .limit(1);

  return row ?? null;
};

const isoDayUtc = (date: Date) => date.toISOString().slice(0, 10);

/** The calendar months `from` to `to` (`YYYY-MM-DD`) spans, each cut to the range. */
const monthsOf = (from: string, to: string) => {
  const months: { start: string; end: string }[] = [];

  for (let start = from; start <= to;) {
    const year = Number(start.slice(0, 4));
    const month = Number(start.slice(5, 7));
    const last = isoDayUtc(new Date(Date.UTC(year, month, 0)));

    months.push({ start, end: last < to ? last : to });
    start = isoDayUtc(new Date(Date.UTC(year, month, 1)));
  }

  return months;
};

/** eBarimt's `yyyy-MM-dd HH:mm:ss`, Mongolia's time, as an instant. */
const portalInstant = (text: string) => {
  const part = (from: number, to: number) => Number(text.slice(from, to));

  return new Date(
    new TZDate(
      part(0, 4),
      part(5, 7) - 1,
      part(8, 10),
      part(11, 13),
      part(14, 16),
      part(17, 19),
      EBARIMT_TIME_ZONE,
    ).getTime(),
  );
};

/** Tögrög to its smallest unit; eBarimt sends VAT with six decimals. */
const minor = (value: number | null | undefined) => Math.round((value ?? 0) * 100);

const purchaseRow = (settingsId: string, bill: PortalPurchase) => ({
  id: newId(),
  settingsId,
  billId: bill.prPosRno,
  billDate: portalInstant(bill.date),
  sellerRegNo: bill.regNo?.trim() ?? '',
  sellerName: bill.name?.trim() ?? '',
  buyerRegNo: bill.buyerRegNo?.trim() ?? '',
  totalAmount: minor(bill.amountTotal),
  totalVat: minor(bill.amountVat),
  totalCityTax: minor(bill.amountCitytax),
  netAmount: minor(bill.amountNet),
  fromType: bill.fromType?.trim() ?? '',
  receiptType: bill.receiptType?.trim() ?? '',
});

const excluded = (column: string) => sql.raw(`excluded.${column}`);

/**
 * Adds the bills, or brings the known ones up to date, by their ДДТД. eBarimt lists some bill
 * twice (under two of its own ids): each is kept once. Returns how many bills it read.
 */
const saveBills = async (tx: Db, settingsId: string, bills: PortalPurchase[]) => {
  const unique = [...new Map(bills.map((bill) => [bill.prPosRno, bill])).values()];
  const rows = unique.map((bill) => purchaseRow(settingsId, bill));

  const batches = Array.from({ length: Math.ceil(rows.length / BATCH) }, (_, index) =>
    rows.slice(index * BATCH, (index + 1) * BATCH),
  );

  await inOrder(batches, (batch) =>
    tx
      .insert(ebarimtPurchases)
      .values(batch)
      .onConflictDoUpdate({
        target: [ebarimtPurchases.orgId, ebarimtPurchases.settingsId, ebarimtPurchases.billId],
        set: {
          billDate: excluded('bill_date'),
          sellerRegNo: excluded('seller_reg_no'),
          sellerName: excluded('seller_name'),
          buyerRegNo: excluded('buyer_reg_no'),
          totalAmount: excluded('total_amount'),
          totalVat: excluded('total_vat'),
          totalCityTax: excluded('total_city_tax'),
          netAmount: excluded('net_amount'),
          fromType: excluded('from_type'),
          receiptType: excluded('receipt_type'),
          updatedAt: sql`now()`,
        },
      }),
  );

  return unique.length;
};

const finish = (orgId: string, settingsId: string, error: string | null) =>
  withOrg(orgId, (tx) =>
    tx
      .update(ebarimtPurchaseLinks)
      .set({ fetchStatus: error ? 'failed' : 'done', fetchError: error, fetchedAt: sql`now()` })
      .where(eq(ebarimtPurchaseLinks.settingsId, settingsId)),
  );

/** What the link asks for: its range, where and as whom, opened from its secret. */
const readAsk = (orgId: string, settingsId: string) =>
  withOrg(orgId, async (tx) => {
    const link = await linkOf(tx, settingsId);

    if (!link?.fetchFrom || !link.fetchTo || link.fetchStatus !== 'running') return null;

    return {
      ...link,
      fetchFrom: link.fetchFrom,
      fetchTo: link.fetchTo,
      ...LinkSecret.parse(JSON.parse(await readSecret(tx, link.secretId))),
    };
  });

/**
 * Fetches the link's range a month at a time: it signs in for each month (a token lasts five
 * minutes, a month's answer can take a minute), saves what it read, and counts it on the link.
 */
const fetchPurchases = async (orgId: string, settingsId: string) => {
  const ask = await readAsk(orgId, settingsId);

  if (!ask) return false;

  await inOrder(monthsOf(ask.fetchFrom, ask.fetchTo), async ({ start, end }) => {
    const token = await signIn(ask.authUrl, ask.username, ask.password);

    const bills = await purchaseList({
      apiUrl: ask.apiUrl,
      token,
      apiKey: ask.apiKey,
      regNo: ask.regNo,
      startDate: `${start} 00:00:00`,
      endDate: `${end} 23:59:59`,
    });

    await withOrg(orgId, async (tx) => {
      const read = await saveBills(tx, settingsId, bills);

      await tx
        .update(ebarimtPurchaseLinks)
        .set({ fetchCount: sql`${ebarimtPurchaseLinks.fetchCount} + ${read}` })
        .where(eq(ebarimtPurchaseLinks.settingsId, settingsId));
    });
  });

  return true;
};

/**
 * Fetches a config's purchases for the range its link names. A refusal or an unreachable tax
 * office ends it as failed with why, kept on the link: staff fetch again once it is fixed.
 */
export const purchaseFetchJob = defineJob({
  queue: 'ebarimt.purchases.fetch',
  payload: z.object({ settingsId: z.string() }),
  retry: { attempts: 1 },
  timeoutSeconds: 40 * 60,
  async handle({ orgId, payload: { settingsId } }) {
    try {
      if (await fetchPurchases(orgId, settingsId)) await finish(orgId, settingsId, null);
    } catch (error) {
      log.warn({ err: error, orgId, settingsId }, 'eBarimt purchases could not be fetched');
      await finish(orgId, settingsId, describeError(error));
    }
  },
  onDead: async ({ payload: { settingsId } }, error, tx) => {
    await tx
      .update(ebarimtPurchaseLinks)
      .set({ fetchStatus: 'failed', fetchError: error, fetchedAt: sql`now()` })
      .where(eq(ebarimtPurchaseLinks.settingsId, settingsId));
  },
});
