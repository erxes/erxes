import {
  type Db,
  ebarimtProductGroups,
  ebarimtProductRules,
  ebarimtReceipts,
  ebarimtSettings,
  paymentInvoices,
  productCategories,
  products,
} from '@erxes/core-db';
import {
  and,
  arrayContains,
  asc,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import { pointsRefunded } from '~/modules/payments/pointsRefunded';
import { firstBarcode } from '~/modules/products/productBarcodes';
import { type ProductInfo, soldLines } from './build';
import { ownReceiptPlugins } from './plugins';

export type ReceiptRow = typeof ebarimtReceipts.$inferSelect;

export type SettingsRow = typeof ebarimtSettings.$inferSelect;

type InvoiceRow = typeof paymentInvoices.$inferSelect;

/** PosAPI takes tögrög only. */
export const RECEIPT_CURRENCY = 'MNT';

/** Why a turned-off config sent nothing: the receipt's error, and the 400's message. */
export const configOff = (settings: Pick<SettingsRow, 'name'>) =>
  `The eBarimt config "${settings.name}" is turned off (Settings › Integrations)`;

/** The invoice's issued receipt: a put that succeeded and wasn't returned or replaced since. */
export const activeReceipt = async (tx: Db, invoiceId: string) => {
  const [row] = await tx
    .select()
    .from(ebarimtReceipts)
    .where(
      and(
        eq(ebarimtReceipts.invoiceId, invoiceId),
        eq(ebarimtReceipts.kind, 'put'),
        eq(ebarimtReceipts.status, 'success'),
        isNull(ebarimtReceipts.inactiveAt),
      ),
    )
    .orderBy(desc(ebarimtReceipts.createdAt))
    .limit(1);

  return row ?? null;
};

/** The organisation's configs, the default first, then oldest first. */
export const listConfigs = (tx: Db) =>
  tx
    .select()
    .from(ebarimtSettings)
    .orderBy(desc(ebarimtSettings.isDefault), asc(ebarimtSettings.createdAt));

/** The config with this id, else the default; null when there is none. */
export const configOf = async (tx: Db, id?: string | null) => {
  const [row] = await tx
    .select()
    .from(ebarimtSettings)
    .where(id ? eq(ebarimtSettings.id, id) : eq(ebarimtSettings.isDefault, true))
    .limit(1);

  return row ?? null;
};

/** True when any config sends receipts. */
export const anyActive = async (tx: Db) => {
  const [row] = await tx
    .select({ id: ebarimtSettings.id })
    .from(ebarimtSettings)
    .where(eq(ebarimtSettings.status, 'active'))
    .limit(1);

  return Boolean(row);
};

/**
 * What the invoice's receipt is for: what it still holds (paid less refunded, money and points
 * alike), of which loyalty points pay `points` (what they paid less what refunds gave back as
 * points). Nothing unless it is paid and gets a receipt: an issued one is returned.
 */
const keptOf = (invoice: InvoiceRow & { pointsRefunded: number }) =>
  invoice.status === 'paid' && invoice.taxReceipt
    ? {
        amount: (invoice.paidAmount ?? invoice.amount) - invoice.refundedAmount,
        points: (invoice.pointsAmount ?? 0) - invoice.pointsRefunded,
      }
    : { amount: 0, points: 0 };

/** What the receipt comes to before lines left off it: less the points, when they are a discount. */
export const receiptAmount = (read: {
  kept: { amount: number; points: number };
  settings: Pick<SettingsRow, 'pointsAs'>;
}) => read.kept.amount - (read.settings.pointsAs === 'discount' ? read.kept.points : 0);

/** The products of the lines: code, short name, barcode, unit and the categories they sit in. */
export const productInfo = async (tx: Db, ids: string[]) => {
  if (!ids.length) return new Map<string, ProductInfo>();

  const rows = await tx
    .select({
      id: products.id,
      code: products.code,
      shortName: products.shortName,
      barcode: firstBarcode(products.id),
      unit: products.unit,
      parentId: products.parentId,
      categoryId: products.categoryId,
    })
    .from(products)
    .where(inArray(products.id, ids));

  const categoryIds = [...new Set(rows.flatMap((row) => row.categoryId ?? []))];

  const ancestors = categoryIds.length
    ? await tx.execute<{ id: string; path: string[] }>(sql`
        with recursive up(id, category_id, depth) as (
          select id, id, 0 from ${productCategories} where ${inArray(productCategories.id, categoryIds)}
          union all
          select up.id, c.parent_id, up.depth + 1 from up
          join ${productCategories} c on c.id = up.category_id
          where c.parent_id is not null
        )
        select id, array_agg(category_id order by depth) as path from up group by id
      `)
    : { rows: [] };

  const paths = new Map(ancestors.rows.map((row) => [row.id, row.path]));

  return new Map(
    rows.map((row) => [
      row.id,
      {
        code: row.code,
        shortName: row.shortName,
        barcode: row.barcode,
        unit: row.unit,
        parentId: row.parentId,
        categoryPath: (row.categoryId && paths.get(row.categoryId)) || [],
      },
    ]),
  );
};

/**
 * The product rules config `settingsId` taxes by (its own and every config's), oldest first: a
 * tie between equally close rules goes to the oldest. Without a config, every rule.
 */
export const rulesOf = (tx: Db, settingsId?: string) =>
  tx
    .select()
    .from(ebarimtProductRules)
    .where(
      settingsId
        ? or(
            sql`cardinality(${ebarimtProductRules.settingsIds}) = 0`,
            arrayContains(ebarimtProductRules.settingsIds, [settingsId]),
          )
        : undefined,
    )
    .orderBy(asc(ebarimtProductRules.createdAt), asc(ebarimtProductRules.id));

/** The active product groups of the invoice's products, in the order they apply. */
const groupsOf = (tx: Db, productIds: string[]) =>
  productIds.length
    ? tx
        .select()
        .from(ebarimtProductGroups)
        .where(
          and(
            eq(ebarimtProductGroups.isActive, true),
            inArray(ebarimtProductGroups.mainProductId, productIds),
            inArray(ebarimtProductGroups.subProductId, productIds),
          ),
        )
        // The order the list shows them in (sort, then id), so the first listed pairs first.
        .orderBy(asc(ebarimtProductGroups.sortOrder), asc(ebarimtProductGroups.id))
    : [];

/** Everything a sync reads before calling out, or null when the invoice needs nothing. */
export const readForSync = async (tx: Db, invoiceId: string) => {
  const [invoice] = await tx
    .select({ ...getTableColumns(paymentInvoices), pointsRefunded })
    .from(paymentInvoices)
    .where(eq(paymentInvoices.id, invoiceId))
    .limit(1);

  if (!invoice) return null;

  const active = await activeReceipt(tx, invoiceId);
  // An issued receipt is replaced or returned through the config that sent it; a new one goes
  // through the invoice's config, else the default.
  const settings = await configOf(tx, active?.settingsId ?? invoice.ebarimtId);

  if (!settings || invoice.currency !== RECEIPT_CURRENCY) return null;

  // The default turned off is eBarimt off: nothing to send. A config the invoice names, or the
  // one that issued its receipt, turned off leaves a receipt unsent: the sync keeps it as failed.
  const off = settings.status !== 'active';

  if (off && !invoice.ebarimtId && !active) return null;

  if ((await ownReceiptPlugins(tx, [invoice.source])).size) return null;

  const ids = [...new Set(soldLines(invoice).flatMap((line) => line.productId ?? []))];

  return {
    invoice,
    kept: keptOf(invoice),
    settings,
    off,
    active,
    catalog: {
      products: await productInfo(tx, ids),
      rules: await rulesOf(tx, settings.id),
      groups: await groupsOf(tx, ids),
    },
  };
};
