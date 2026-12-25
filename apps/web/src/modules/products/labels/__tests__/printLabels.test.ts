// @vitest-environment happy-dom
import type { ProductLabel, ProductLabelSettings } from '@erxes/core-contract';
import type * as Ui from 'erxes-ui';
import { createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  callsTo,
  click,
  control,
  field,
  masked,
  member,
  mount,
  reset,
  serve,
  setUp,
  shows,
  typeText,
} from '~/modules/loyalty/__tests__/loyaltyHarness';

const printed: string[] = [];

vi.mock('~/modules/auth/session', async () => {
  const loyalty = await import('~/modules/loyalty/__tests__/loyaltyHarness');

  return {
    useCan: () => (action: string) => loyalty.member.can(action),
    useSession: () => loyalty.SESSION,
  };
});

vi.mock('erxes-ui', async (original) => ({
  ...(await original<typeof Ui>()),
  printHtml: (html: string) => {
    printed.push(html);

    return Promise.resolve();
  },
}));

const SETTINGS: ProductLabelSettings = {
  style: 'barcode',
  paper: 'roll',
  widthMm: 40,
  heightMm: 30,
  sheetColumns: 3,
  sheetRows: 7,
  sheetMarginTopMm: 15.1,
  sheetMarginSideMm: 7.2,
  sheetColumnGapMm: 2.5,
  sheetRowGapMm: 0,
  showName: true,
  showPrice: false,
  showCode: false,
};

const product = (fields: Partial<ProductLabel>): ProductLabel => ({
  id: 'product-1',
  name: 'Mug',
  code: null,
  price: 1_200_000,
  currency: 'MNT',
  variantOptions: {},
  barcodes: ['4006381333931'],
  imageId: 'file-1',
  ...fields,
});

const openWindow = async (products: ProductLabel[], text: string) => {
  const { PrintLabels } = await import('../PrintLabels');

  answers.set('POST /product-labels', () => ({ data: products }));

  return mount(
    '/products',
    text,
    createElement(PrintLabels, {
      productIds: products.map((item) => item.id),
      open: true,
      onOpenChange: () => undefined,
    }),
  );
};

/** The labels of the last print, by page. */
const lastPrint = () => {
  const page = new DOMParser().parseFromString(printed.at(-1) ?? '', 'text/html');

  return {
    pages: [...page.querySelectorAll('.page')].map((item) => item.textContent),
    images: [...page.querySelectorAll('img')].map((image) => image.getAttribute('src')),
    css: page.querySelector('style')?.textContent ?? '',
  };
};

describe('printing barcode labels', { timeout: 30_000 }, () => {
  beforeAll(() => setUp(import('../PrintLabels'), import('../LabelSettingsPage')));

  beforeEach(() => {
    serve();
    printed.length = 0;
    member.can = (action) => action === 'products.manage';
    answers.set('GET /product-labels/settings', () => SETTINGS);
  });

  afterEach(reset);

  it('prints as many labels as asked, named by their variant, and skips products it can’t', async () => {
    await openWindow(
      [
        product({ name: 'Shirt', variantOptions: { Size: 'M' } }),
        product({ id: 'product-2', name: 'Cup', barcodes: [] }),
        product({ id: 'product-3', name: 'Bowl', barcodes: ['Аяга'] }),
      ],
      'Shirt, M',
    );
    await shows('No barcode, skipped');
    await shows('Letters a scanner can’t read, skipped');
    await masked();
    await typeText(field('Copies of Shirt, M'), '3');
    await click(control('Print 3 labels'));

    const { pages, images, css } = lastPrint();

    expect(pages).toHaveLength(3);
    expect(pages[0]).toContain('Shirt, M');
    expect(images).toEqual([]);
    expect(css).toContain('size: 40mm 30mm');
  });

  it('prints the image on A4 stickers when picked for this print', async () => {
    await openWindow([product({})], 'Mug');
    await click(control('Image + barcode'));
    await click(control('A4 stickers'));
    await shows('Start at sticker');
    await click(control('Print 1 label'));

    expect(lastPrint().images).toEqual(['/core/v1/files/file-1/download']);
    expect(lastPrint().css).toContain('size: A4');
    expect(callsTo('PUT', '/product-labels/settings')).toEqual([]);
  });

  it('adds a variant’s options to its name unless the name has them as words', async () => {
    await openWindow(
      [
        product({ name: 'Basic tee', variantOptions: { Size: 'S' } }),
        product({ id: 'product-2', name: 'Mug - Dark red', variantOptions: { Color: 'dark red' } }),
      ],
      'Basic tee, S',
    );

    expect(field('Copies of Mug - Dark red')).not.toBeNull();
  });

  it('says so when no product has a barcode', async () => {
    await openWindow([product({ barcodes: [] })], 'None of these products has a barcode');

    expect(control('Print 0 labels')?.hasAttribute('disabled')).toBe(true);
  });

  it('says how many products one print takes', async () => {
    const many = Array.from({ length: 1001 }, (_, index) => product({ id: `product-${index}` }));

    await openWindow(many, 'One print takes up to 1000 products');

    expect(callsTo('POST', '/product-labels')).toEqual([]);
  });

  it('says how many labels one print has', async () => {
    const many = Array.from({ length: 6 }, (_, index) =>
      product({ id: `product-${index}`, name: `Mug ${index}` }),
    );

    await openWindow(many, 'Mug 5');
    await masked();

    for (const { name } of many) await typeText(field(`Copies of ${name}`), '999');
    await shows('One print takes up to 5000 labels');

    expect(control('Print 5994 labels')?.hasAttribute('disabled')).toBe(true);
  });

  it('saves the defaults, and not a sheet whose stickers don’t fit', async () => {
    const { LabelSettingsPage } = await import('../LabelSettingsPage');

    answers.set('PUT /product-labels/settings', ({ body }) => body);
    await mount('/products/settings/labels', 'Barcode labels', createElement(LabelSettingsPage));
    await shows('Paper');
    await click(control('A4 stickers'));
    await masked();
    await typeText(field('Side margin'), '95');
    await shows('The stickers don’t fit on an A4 sheet');
    expect(control('Save')?.hasAttribute('disabled')).toBe(true);
    await typeText(field('Side margin'), '5');
    await click(control('Save'));
    await shows('Label settings saved');

    expect(callsTo('PUT', '/product-labels/settings')[0]?.body).toEqual({
      ...SETTINGS,
      paper: 'sheet',
      sheetMarginSideMm: 5,
    });
  });
});
