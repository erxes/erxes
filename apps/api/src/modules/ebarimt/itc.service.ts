import { TZDate } from '@date-fns/tz';
import type { coreContract, EbarimtItcSaleKind } from '@erxes/core-contract';
import { caller, type Db, ebarimtItcLinks, requestOrgId, withOrg } from '@erxes/core-db';
import { EBARIMT_ITC_SALE_KINDS, EBARIMT_TIME_ZONE } from '@erxes/core-db/enums';
import type { InferContractRouterInputs } from '@orpc/contract';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { fail, notFound } from '~/http/errors';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { readSecret, saveSecret } from '~/modules/secrets/vault';
import { type PortalPurchase, type PortalSale, purchaseList, salesList, signIn } from './itc';
import { configOf } from './plan';
import { checkUrl } from './settings.service';

type Inputs = InferContractRouterInputs<typeof coreContract>['ebarimt'];

/** What a link's secret holds: the eBarimt user's password and the tax office's API key. */
const LinkSecret = z.object({ password: z.string(), apiKey: z.string() });

const needConfig = async (client: Db, id: string) => {
  const settings = await configOf(client, id);

  if (!settings) throw notFound('eBarimt config');

  return settings;
};

const linkOf = async (client: Db, settingsId: string) => {
  const [row] = await client
    .select()
    .from(ebarimtItcLinks)
    .where(eq(ebarimtItcLinks.settingsId, settingsId))
    .limit(1);

  return row ?? null;
};

export const itcLink = async (client: Db, { ebarimtId }: { ebarimtId: string }) => {
  await needConfig(client, ebarimtId);

  return linkOf(client, ebarimtId);
};

const audit = (client: Db, action: string, settingsId: string, username: string) =>
  recordAudit(client, {
    action,
    targetType: 'ebarimt_settings',
    targetId: settingsId,
    targetLabel: username,
    metadata: { username },
  });

/** The link and its opened secret; null when the config has none. */
const openLink = async (client: Db, settingsId: string) => {
  const link = await linkOf(client, settingsId);

  return link
    ? { ...link, ...LinkSecret.parse(JSON.parse(await readSecret(client, link.secretId))) }
    : null;
};

const endpointOf = (url: string) => new URL(url.trim()).href.replace(/\/+$/, '');

/**
 * Links the eBarimt user a config reaches ITC as, after the tax office lets it sign in; a
 * password or key left out is the one kept if both endpoints stay the same. Calls out: outside any scope. 400 INVALID_URL,
 * EBARIMT_SIGN_IN_FAILED; 404; 503 TAX_OFFICE_UNAVAILABLE.
 */
export const saveItcLink = async ({
  ebarimtId,
  password,
  apiKey,
  ...input
}: Inputs['saveItcLink']) => {
  checkUrl(input.authUrl);
  checkUrl(input.apiUrl);

  const kept = await withOrg(requestOrgId(), async (tx) => {
    await needConfig(tx, ebarimtId);

    return openLink(tx, ebarimtId);
  });

  const sameEndpoints =
    kept &&
    endpointOf(input.authUrl) === endpointOf(kept.authUrl) &&
    endpointOf(input.apiUrl) === endpointOf(kept.apiUrl);

  const sealed = {
    password: password ?? (sameEndpoints ? kept.password : undefined),
    apiKey: apiKey ?? (sameEndpoints ? kept.apiKey : undefined),
  };

  if (!sealed.password || !sealed.apiKey) {
    throw fail('EBARIMT_SIGN_IN_FAILED', 'Enter the eBarimt user’s password and the API key');
  }

  await signIn(input.authUrl, input.username, sealed.password);

  return withOrg(requestOrgId(), async (tx) => {
    const secretId = await saveSecret(tx, JSON.stringify(sealed), kept?.secretId);
    const values = { ...input, secretId, updatedBy: caller('user').userId };

    const row = oneRow(
      await tx
        .insert(ebarimtItcLinks)
        .values({ settingsId: ebarimtId, ...values })
        .onConflictDoUpdate({
          target: [ebarimtItcLinks.orgId, ebarimtItcLinks.settingsId],
          set: { ...values, updatedAt: sql`now()` },
        })
        .returning(),
    );

    await audit(tx, 'ebarimt.itc_linked', ebarimtId, row.username);

    return row;
  });
};

/** Forgets the eBarimt user; its secret goes with the row. */
export const removeItcLink = async (client: Db, { ebarimtId }: { ebarimtId: string }) => {
  await needConfig(client, ebarimtId);

  const [removed] = await client
    .delete(ebarimtItcLinks)
    .where(eq(ebarimtItcLinks.settingsId, ebarimtId))
    .returning();

  if (removed) await audit(client, 'ebarimt.itc_unlinked', ebarimtId, removed.username);

  return { ok: true as const };
};

/**
 * Signs in as the config's eBarimt user, reading the link in a short scope first: the calls
 * that follow go out after it. 404, 409 EBARIMT_ITC_NOT_LINKED.
 */
const signedIn = async (ebarimtId: string) => {
  const link = await withOrg(requestOrgId(), async (tx) => {
    await needConfig(tx, ebarimtId);

    return openLink(tx, ebarimtId);
  });

  if (!link) throw fail('EBARIMT_ITC_NOT_LINKED', 'Link the company’s eBarimt user first');

  const token = await signIn(link.authUrl, link.username, link.password);

  return { link, ask: { apiUrl: link.apiUrl, token, apiKey: link.apiKey } };
};

/** eBarimt's `yyyy-MM-dd HH:mm:ss` as an instant, in Mongolia's time unless said otherwise. */
const portalInstant = (value: string, timeZone = EBARIMT_TIME_ZONE) => {
  const part = (from: number, to: number) => Number(value.slice(from, to));

  return new Date(
    new TZDate(
      part(0, 4),
      part(5, 7) - 1,
      part(8, 10),
      part(11, 13),
      part(14, 16),
      part(17, 19),
      timeZone,
    ).getTime(),
  );
};

/** Tögrög to its smallest unit; eBarimt sends VAT with six decimals. */
const minor = (value: number | null | undefined) => Math.round((value ?? 0) * 100);

const words = (value: string | number | null | undefined) => String(value ?? '').trim();

/** Each bill once, by its ДДТД: eBarimt lists some twice (under two ids of its own). */
const once = <T>(bills: T[], key: (bill: T) => string) => [
  ...new Map(bills.map((bill) => [key(bill), bill])).values(),
];

/**
 * When eBarimt dated a purchase. A payment receipt against an invoice comes dated in UTC, so it
 * reads as the day before the one asked: one dated before the day is read as UTC.
 */
const purchaseDate = (bill: PortalPurchase, dayStart: Date) => {
  const local = portalInstant(bill.date);

  return local < dayStart ? portalInstant(bill.date, 'UTC') : local;
};

/** The bills other merchants issued to the company on a day. Calls out: outside any scope. */
export const itcPurchases = async ({ ebarimtId, day }: Inputs['itcPurchases']) => {
  const { link, ask } = await signedIn(ebarimtId);
  const dayStart = portalInstant(`${day} 00:00:00`);

  const bills = await purchaseList({
    ...ask,
    regNo: link.regNo,
    startDate: `${day} 00:00:00`,
    endDate: `${day} 23:59:59`,
  });

  return {
    bills: once(bills, (bill) => bill.prPosRno).map((bill) => ({
      billId: bill.prPosRno,
      billDate: purchaseDate(bill, dayStart),
      sellerRegNo: words(bill.regNo),
      sellerName: words(bill.name),
      buyerRegNo: words(bill.buyerRegNo),
      totalAmount: minor(bill.amountTotal),
      totalVat: minor(bill.amountVat),
      totalCityTax: minor(bill.amountCitytax),
      netAmount: minor(bill.amountNet),
      fromType: words(bill.fromType),
      receiptType: words(bill.receiptType),
    })),
  };
};

const saleRow = (bill: PortalSale) => ({
  billId: bill.posRno,
  billDate: portalInstant(bill.posRdate),
  buyerRegNo: words(bill.csmrRegNo),
  buyerName: words(bill.csmrName),
  totalAmount: minor(bill.posRamt),
  totalVat: minor(bill.posVamt),
  totalCityTax: minor(bill.citytax),
  netAmount: minor(bill.netAmt),
  fromType: words(bill.fromType),
  posNo: words(bill.posNo),
  operatorName: words(bill.operatorName),
  taxType: words(bill.taxType),
  districtCode: words(bill.districtCode),
  parentBillId: words(bill.prParentRno) || null,
});

/** The bills the company issued on a day, of a kind. Calls out: outside any scope. */
export const itcSales = async ({
  ebarimtId,
  day,
  kind,
}: Inputs['itcSales'] & { kind: EbarimtItcSaleKind }) => {
  const { ask } = await signedIn(ebarimtId);
  const bills = await salesList({ ...ask, day, status: EBARIMT_ITC_SALE_KINDS.indexOf(kind) });

  return { bills: once(bills, (bill) => bill.posRno).map(saleRow) };
};
