import { oc } from '@orpc/contract';
import { z } from 'zod';
import { Id, readsByPost } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import { LineTax } from './invoiceLines';
import { EbarimtTaxType } from './values';

/**
 * A sale's tax as its eBarimt config sets it, kept on the order (`taxInfo`): VAT when the
 * merchant pays it, city tax when the config charges it. Every line takes it unless the line
 * keeps an exception (`EbarimtLineTaxInfo`).
 */
export const EbarimtTaxInfo = z.object({
  ebarimtId: Id,
  hasVat: z.boolean(),
  vatPercent: z.number().min(0).max(100),
  hasCtax: z.boolean(),
  ctaxPercent: z.number().min(0).max(100),
});

export type EbarimtTaxInfo = z.infer<typeof EbarimtTaxInfo>;

/**
 * A line's exception to its sale's `taxInfo`, kept on the line; none: the line is taxed as the
 * sale. With VAT, a line may be `VAT_FREE` or `VAT_ZERO` (with the tax office's `taxCode`);
 * without it, none is. Any line may be `NOT_SEND`, left off the receipt and untaxed. Without
 * city tax, a line may carry one (`ctaxPercent`); with it, every line still taxed does.
 */
export const EbarimtLineTaxInfo = z.object({
  taxType: EbarimtTaxType.exclude(['VAT_ABLE']).nullable(),
  taxCode: z.string().max(20).nullable(),
  ctaxPercent: z.number().min(0).max(100).nullable(),
});

export type EbarimtLineTaxInfo = z.infer<typeof EbarimtLineTaxInfo>;

/**
 * How one line is taxed, from its sale's `taxInfo` and its own exception (null: taxed as the
 * sale). Core's receipts tax lines by it, and a plugin sends its `hasVat` and `hasCtax` to
 * accounting, so the receipt and the posting can't differ. A line with a `taxType` (VAT-free, 0 %,
 * left off) carries neither tax; VAT at 0 % is still VAT (`hasVat`, `vatPercent` 0).
 */
export const taxOfLine = (order: EbarimtTaxInfo, line: EbarimtLineTaxInfo | null) => {
  const taxed = !line?.taxType;

  return {
    hasVat: taxed && order.hasVat,
    vatPercent: taxed ? order.vatPercent : 0,
    hasCtax: taxed && (order.hasCtax || line?.ctaxPercent != null),
    ctaxPercent: taxed ? (line?.ctaxPercent ?? order.ctaxPercent) : 0,
  };
};

const { EBARIMT_NOT_SET_UP } = ERRORS;

/**
 * How a sale is taxed, for a plugin that sells through eBarimt: it asks when the sale is made,
 * keeps the answer on its order and lines, and sends the same to accounting.
 */
export const ebarimtTaxInfoContract = {
  taxInfo: oc
    .errors({ ...COMMON_ERRORS, EBARIMT_NOT_SET_UP })
    .route({
      method: 'POST',
      path: '/ebarimt/tax-info',
      spec: readsByPost,
      summary: 'Tax a sale’s lines',
      description:
        'The sale’s `taxInfo` from eBarimt config `ebarimtId` (else the default), and each line’s exception to it by the product rules (else the line’s `tax`), in the lines’ order: null for a line taxed as the sale. What core’s own receipts tax by. 404 NOT_FOUND for an unknown config, 409 EBARIMT_NOT_SET_UP when there is none',
    })
    .input(
      z.object({
        ebarimtId: Id.optional(),
        lines: z.array(z.object({ productId: Id.nullish(), tax: LineTax.optional() })).max(2000),
      }),
    )
    .output(z.object({ taxInfo: EbarimtTaxInfo, lines: z.array(EbarimtLineTaxInfo.nullable()) })),
};
