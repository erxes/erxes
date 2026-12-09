import type { EbarimtReceiptFilters, EbarimtReceiptQuery } from '@erxes/core-contract';
import { caller, type Db, ebarimtReceipts, paymentInvoices } from '@erxes/core-db';
import {
  type AnyColumn,
  and,
  desc,
  eq,
  getTableColumns,
  ilike,
  inArray,
  isNull,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { containsPattern, keysetPage } from '~/lib/keyset';
import { orgTimezone } from '~/lib/orgTime';
import { compileRecordFilter } from '~/modules/views/recordFilter';
import { RECEIPT_CURRENCY } from './plan';

/** A plugin reads and changes only its own invoices' receipts. */
export const ownSource = () => {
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
      referenceNumber: sql<
        string | null
      >`coalesce(${ebarimtReceipts.referenceNumber}, ${paymentInvoices.referenceNumber})`,
      currency: sql<string>`coalesce(${paymentInvoices.currency}, ${RECEIPT_CURRENCY})`,
      recorded: sql<boolean>`${ebarimtReceipts.source} is not null`,
    })
    .from(ebarimtReceipts)
    .leftJoin(paymentInvoices, eq(paymentInvoices.id, ebarimtReceipts.invoiceId));

type Whose = 'source' | 'referenceId' | 'referenceNumber';

/**
 * The receipt's own value is it (one a plugin recorded), else its invoice's is: the invoices
 * found first, by their index, so a busy register is not read row by row.
 */
const whoseIs = (column: Whose, value: string) =>
  or(
    eq(ebarimtReceipts[column], value),
    and(
      isNull(ebarimtReceipts.source),
      inArray(
        ebarimtReceipts.invoiceId,
        sql`(select ${paymentInvoices.id} from ${paymentInvoices} where ${paymentInvoices[column]} = ${value})`,
      ),
    ),
  );

/** Midnight starting a day in the organisation's time zone. */
const dayStart = (day: string, timeZone: string, after = 0) =>
  sql`((${day}::date + ${after}::int)::timestamp at time zone ${timeZone})`;

/** The words found as typed in a bill, a buyer or the plugin's record; a name by its part. */
const searchWhere = (search: string) =>
  or(
    eq(ebarimtReceipts.billId, search),
    eq(ebarimtReceipts.customerTin, search),
    eq(ebarimtReceipts.consumerNo, search),
    ilike(ebarimtReceipts.customerName, containsPattern(search)),
    whoseIs('referenceId', search),
    whoseIs('referenceNumber', search),
  );

/** What the filters find, a plugin's own receipts only. 400 INVALID_FILTER. */
const receiptsWhere = async (
  client: Db,
  filters: EbarimtReceiptFilters & { recorded?: false },
): Promise<SQL | undefined> => {
  const source = ownSource() ?? filters.source;

  return and(
    filters.invoiceId ? eq(ebarimtReceipts.invoiceId, filters.invoiceId) : undefined,
    filters.status ? eq(ebarimtReceipts.status, filters.status) : undefined,
    filters.recorded === false ? isNull(ebarimtReceipts.source) : undefined,
    source ? whoseIs('source', source) : undefined,
    filters.referenceId ? whoseIs('referenceId', filters.referenceId) : undefined,
    filters.search ? searchWhere(filters.search) : undefined,
    await compileRecordFilter(client, 'ebarimt_receipt', filters.filter),
  );
};

export const listReceipts = async (
  client: Db,
  query: EbarimtReceiptQuery & {
    /** false: only those core sent (the integration's state counts those it can send again). */
    recorded?: false;
  },
) =>
  keysetPage(
    client,
    {
      table: ebarimtReceipts,
      id: ebarimtReceipts.id,
      createdAt: ebarimtReceipts.createdAt,
      countCap: 10_000,
    },
    await receiptsWhere(client, query),
    query,
    (where, orderBy, limit) =>
      selectReceipts(client)
        .where(where)
        .orderBy(...orderBy, desc(ebarimtReceipts.id))
        .limit(limit),
  );

const issued = sql`${ebarimtReceipts.kind} = 'put' and ${ebarimtReceipts.status} = 'success'`;

const issuedSum = (column: AnyColumn) =>
  sql<number>`coalesce(sum(${column}) filter (where ${issued}), 0)::bigint`.mapWith(Number);

/** Each asked day's count and issued totals, the days in the organisation's time zone. */
export const receiptDays = async (
  client: Db,
  input: EbarimtReceiptFilters & { days: string[] },
) => {
  const timeZone = await orgTimezone(client);
  const day = sql<string>`to_char(${ebarimtReceipts.createdAt} at time zone ${timeZone}, 'YYYY-MM-DD')`;

  const asked = or(
    ...input.days.map(
      (one) =>
        sql`(${ebarimtReceipts.createdAt} >= ${dayStart(one, timeZone)} and ${ebarimtReceipts.createdAt} < ${dayStart(one, timeZone, 1)})`,
    ),
  );

  const data = await client
    .select({
      day,
      count: sql<number>`count(*)::int`.mapWith(Number),
      totalAmount: issuedSum(ebarimtReceipts.totalAmount),
      totalVat: issuedSum(ebarimtReceipts.totalVat),
      totalCityTax: issuedSum(ebarimtReceipts.totalCityTax),
    })
    .from(ebarimtReceipts)
    .where(and(await receiptsWhere(client, input), asked))
    // By position: the zone is a bound parameter, so a repeated expression would not match.
    .groupBy(sql`1`)
    .orderBy(sql`1 desc`);

  return { data };
};
