import type { InvoiceLine } from '@erxes/core-db';
import type { MsdKeys } from './client';

/** A paid invoice paid through Toki is marked so in Microsoft Dynamics. */
const TOKI = 'toki';

export interface OrderInvoice {
  referenceId: string;
  lines: InvoiceLine[];
}

interface MsdLine {
  No: string;
  Quantity: number;
}

export type BuiltOrder =
  | { ok: true; order: Record<string, string | boolean>; lines: MsdLine[] }
  | { ok: false; error: string };

/**
 * The sales order for a paid invoice: the connection's defaults, the
 * invoice's record as the external document number, and a line per product
 * by its code. Lines without a product (a delivery fee) aren't items there and
 * stay out; a product without a code fails the whole order, since Microsoft
 * Dynamics knows items only by code.
 */
export const buildOrder = (
  keys: MsdKeys,
  invoice: OrderInvoice,
  codes: ReadonlyMap<string, string | null>,
  gatewayKey: string | null,
): BuiltOrder => {
  const items = invoice.lines.flatMap((line) =>
    line.productId ? [{ line, code: codes.get(line.productId) ?? null }] : [],
  );

  const uncoded = items.filter((item) => !item.code).map((item) => item.line.name);

  if (uncoded.length) {
    return { ok: false, error: `Products without a code: ${uncoded.join(', ')}` };
  }

  const lines = items.flatMap(({ line, code }) =>
    code ? [{ No: code, Quantity: line.quantity }] : [],
  );

  if (!lines.length) return { ok: false, error: 'The invoice has no product lines' };

  return {
    ok: true,
    order: {
      Sell_to_Customer_No: keys.customerNo,
      External_Document_No: invoice.referenceId,
      Location_Code: keys.locationCode,
      Responsibility_Center: keys.responsibilityCenter ?? '',
      Payment_Method_Code: keys.paymentMethodCode ?? 'CASH',
      Payment_Terms_Code: keys.paymentTermsCode ?? '',
      Customer_Price_Group: keys.customerPriceGroup ?? '',
      VAT_Bus_Posting_Group: keys.vatBusPostingGroup ?? '',
      Deal_Type_Code: keys.dealTypeCode ?? 'NORMAL',
      BillType: keys.billType ?? 'Receipt',
      Sync_Type: gatewayKey === TOKI ? 'TOKI' : (keys.syncType ?? ''),
      Prices_Including_VAT: true,
    },
    lines,
  };
};
