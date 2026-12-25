import type { ProductLabel } from '@erxes/core-contract';
import { useMoney } from 'erxes-ui';
import { fileDownloadUrl } from '~/lib/files';
import { barcodeFormat } from './barcode';
import type { PrintedLabel } from './labelPage';

/** What the member picked for one product; the first barcode, once, until then. */
export interface LabelPick {
  barcode?: string;
  copies?: number;
}

/** The text's words, lower case, with a space around each: ` white shirt m `. */
const wordsOf = (text: string) =>
  ` ${text
    .toLowerCase()
    .split(/[\s,;:/()-]+/)
    .join(' ')} `;

/** The product's name, with the options that set a variant apart when the name leaves them out. */
export const nameOf = ({ name, variantOptions }: ProductLabel) => {
  const words = wordsOf(name);

  return [
    name,
    ...Object.values(variantOptions).filter((value) => !words.includes(wordsOf(value))),
  ].join(', ');
};

/** The barcodes a scanner can read. */
export const printableOf = (product: ProductLabel) =>
  product.barcodes.filter((barcode) => barcodeFormat(barcode));

/** What prints: each product with a barcode, as its row says. */
export const usePrinted = (
  products: ProductLabel[],
  picks: Record<string, LabelPick>,
): PrintedLabel[] => {
  const money = useMoney();

  return products.flatMap((product) => {
    const pick = picks[product.id];
    const barcode = pick?.barcode ?? printableOf(product)[0];

    if (!barcode) return [];

    return {
      name: nameOf(product),
      code: product.code,
      price: money(product.price, product.currency),
      imageUrl: product.imageId && fileDownloadUrl(product.imageId),
      barcode,
      copies: pick?.copies ?? 1,
    };
  });
};
