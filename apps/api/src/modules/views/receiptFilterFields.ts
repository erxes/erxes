import {
  type Db,
  EBARIMT_BUYER_TYPES,
  EBARIMT_RECEIPT_KINDS,
  EBARIMT_RECEIPT_STATUSES,
  ebarimtReceipts,
  ebarimtSettings,
  paymentInvoices,
  pluginInstallations,
} from '@erxes/core-db';
import { asc, type SQL, sql } from 'drizzle-orm';
import { RECEIPT_CURRENCY } from '~/modules/ebarimt/plan';
import { field, type FieldSpec, idsNamed, storedValues } from './fieldSpec';

type Whose = 'source' | 'referenceType' | 'referenceId' | 'referenceNumber';

/** What a plugin recorded on the receipt, else its invoice's. */
const whose = (column: Whose): SQL =>
  sql`coalesce(${ebarimtReceipts[column]}, (select ${paymentInvoices[column]} from ${paymentInvoices} where ${paymentInvoices.id} = ${ebarimtReceipts.invoiceId}))`;

/** A bill type is stored upper-case. */
const upper = (names: string[]) => storedValues(names, (name) => name.toUpperCase());

/** Configs by name: rules name them, the receipt holds the id. */
const configField = async (client: Db) => {
  const names = (
    await client
      .select({ name: ebarimtSettings.name })
      .from(ebarimtSettings)
      .orderBy(asc(ebarimtSettings.name))
  ).map((row) => row.name);

  return field('settingsId', 'Config', 'select', sql`${ebarimtReceipts.settingsId}`, {
    options: names,
    lookup: idsNamed(ebarimtSettings, ebarimtSettings.id, ebarimtSettings.name),
  });
};

/**
 * Whose receipts they can be: core's and the plugins that may bill (`payments:write`). Read from
 * the installations, a few rows, never from the receipts themselves.
 */
const sourcesOf = async (client: Db) => [
  'core',
  ...(
    await client
      .select({ plugin: pluginInstallations.plugin })
      .from(pluginInstallations)
      .where(sql`'payments:write' = any(${pluginInstallations.grantedScopes})`)
      .orderBy(asc(pluginInstallations.plugin))
  ).map((row) => row.plugin),
];

/** Amounts are kept in tögrög's smallest unit, whatever the organisation's currency. */
const money = { currency: RECEIPT_CURRENCY };

/** What eBarimt's activity filters by: the receipt, its buyer and bill, the plugin's record. */
export const receiptFields = async (client: Db): Promise<FieldSpec[]> => [
  field('status', 'Status', 'select', sql`${ebarimtReceipts.status}`, {
    options: [...EBARIMT_RECEIPT_STATUSES],
    lookup: storedValues,
  }),
  field('kind', 'Kind', 'select', sql`${ebarimtReceipts.kind}`, {
    options: [...EBARIMT_RECEIPT_KINDS],
    lookup: storedValues,
  }),
  await configField(client),
  field('buyerType', 'Bill type', 'select', sql`${ebarimtReceipts.buyerType}`, {
    options: [...EBARIMT_BUYER_TYPES],
    lookup: upper,
  }),
  field('billId', 'ДДТД', 'text', sql`${ebarimtReceipts.billId}`),
  field('customerTin', 'Buyer TIN', 'text', sql`${ebarimtReceipts.customerTin}`),
  field('customerName', 'Buyer name', 'text', sql`${ebarimtReceipts.customerName}`),
  field('consumerNo', 'Consumer number', 'text', sql`${ebarimtReceipts.consumerNo}`),
  field('totalAmount', 'Amount', 'number', sql`${ebarimtReceipts.totalAmount}`, money),
  field('totalVat', 'VAT', 'number', sql`${ebarimtReceipts.totalVat}`, money),
  field('totalCityTax', 'City tax', 'number', sql`${ebarimtReceipts.totalCityTax}`, money),
  field('source', 'Plugin', 'select', whose('source'), { options: await sourcesOf(client) }),
  field('referenceType', 'Record type', 'text', whose('referenceType')),
  field('referenceId', 'Record id', 'text', whose('referenceId')),
  field('referenceNumber', 'Number', 'text', whose('referenceNumber')),
  field('error', 'Error', 'text', sql`${ebarimtReceipts.error}`),
  field('createdAt', 'Created', 'date', sql`${ebarimtReceipts.createdAt}`),
];
