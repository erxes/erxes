import { productLabelSettings, products } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, readsByPost } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import { LABEL_PRODUCTS_MAX, LABELS_MAX, labelFits } from './labelSize';

const base = oc.errors({ ...COMMON_ERRORS, LIMIT_EXCEEDED: ERRORS.LIMIT_EXCEEDED });

/** A product as its label prints it. */
export const ProductLabel = createSelectSchema(products, {
  id: Id,
  price: () => z.int(),
  variantOptions: z.record(z.string(), z.string()),
})
  .pick({ id: true, name: true, code: true, price: true, currency: true, variantOptions: true })
  .extend({
    /** Every barcode it is sold under; the first prints unless another is picked. */
    barcodes: z.array(z.string()),
    /** Its main image, or its item's when a variant has none. */
    imageId: Id.nullable(),
  });

export type ProductLabel = z.infer<typeof ProductLabel>;

const millimetres = (min: number, max: number) => () => z.number().min(min).max(max);

const count = () => z.int().min(1).max(30);

/** How product labels print: what they show, and the roll's and the A4 sheet's sizes. */
export const ProductLabelSettings = createSelectSchema(productLabelSettings, {
  widthMm: millimetres(15, 200),
  heightMm: millimetres(10, 300),
  sheetColumns: count,
  sheetRows: count,
  sheetMarginTopMm: millimetres(0, 100),
  sheetMarginSideMm: millimetres(0, 100),
  sheetColumnGapMm: millimetres(0, 50),
  sheetRowGapMm: millimetres(0, 50),
}).pick({
  style: true,
  paper: true,
  widthMm: true,
  heightMm: true,
  sheetColumns: true,
  sheetRows: true,
  sheetMarginTopMm: true,
  sheetMarginSideMm: true,
  sheetColumnGapMm: true,
  sheetRowGapMm: true,
  showName: true,
  showPrice: true,
  showCode: true,
});

export type ProductLabelSettings = z.infer<typeof ProductLabelSettings>;

/**
 * Barcode labels for goods and shelves. The browser draws and prints them; core keeps how they
 * look and says what goes on each.
 */
export const productLabelsContract = {
  list: base
    .route({
      method: 'POST',
      path: '/product-labels',
      spec: readsByPost,
      summary: 'List products as labels',
      description:
        'What to print for these products, in the order asked, each once. An item with variants gives its active variants, by code, and itself only when it has a barcode of its own. 400 LIMIT_EXCEEDED past 5000 labels',
    })
    .input(z.object({ ids: z.array(Id).min(1).max(LABEL_PRODUCTS_MAX) }))
    .output(z.object({ data: z.array(ProductLabel).max(LABELS_MAX) })),
  settings: base
    .route({
      method: 'GET',
      path: '/product-labels/settings',
      summary: 'Get the label settings',
      description: 'How product labels print, the defaults until someone changes them',
    })
    .output(ProductLabelSettings),
  saveSettings: base
    .route({
      method: 'PUT',
      path: '/product-labels/settings',
      summary: 'Change the label settings',
      description:
        'Set how product labels print. 400 INVALID_INPUT when the stickers don’t fit on an A4 sheet',
    })
    .input(
      ProductLabelSettings.refine((settings) => labelFits({ ...settings, paper: 'sheet' }), {
        path: ['sheetColumns'],
        message: 'The stickers don’t fit on an A4 sheet',
      }),
    )
    .output(ProductLabelSettings),
};
