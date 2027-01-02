// @vitest-environment happy-dom
import type { ProductLabelSettings } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import { barcodeFormat, encodeBarcode } from '../barcode';
import { barWidth, labelPage, type PrintedLabel, tooThin } from '../labelPage';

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

const label = (fields: Partial<PrintedLabel> = {}): PrintedLabel => ({
  name: 'Mug',
  code: 'MUG-1',
  price: '₮12,000',
  imageUrl: '/mug.png',
  barcode: '4006381333931',
  copies: 1,
  ...fields,
});

const draw = (labels: PrintedLabel[], fields: Partial<ProductLabelSettings> = {}, startAt = 1) => {
  const document = new DOMParser().parseFromString(
    labelPage(labels, { ...SETTINGS, ...fields }, { startAt }),
    'text/html',
  );

  return {
    pages: [...document.querySelectorAll('.page')],
    labels: [...document.querySelectorAll('.label')],
    images: [...document.querySelectorAll('img')],
    text: document.body.textContent,
    css: document.querySelector('style')?.textContent ?? '',
  };
};

describe('barcodes', () => {
  it('prints 13 and 8 digits with a right check digit as EAN, anything else as Code 128', () => {
    expect(barcodeFormat('4006381333931')).toBe('EAN13');
    expect(barcodeFormat('96385074')).toBe('EAN8');
    expect(barcodeFormat('4006381333932')).toBe('CODE128');
    expect(barcodeFormat('MUG-1')).toBe('CODE128');
    expect(barcodeFormat('036000291452')).toBe('CODE128');
  });

  it('has no bars for what no scanner reads', () => {
    expect(barcodeFormat('Аяга-1')).toBeNull();
    expect(encodeBarcode('Аяга-1')).toBeNull();
  });

  it('encodes an EAN-13 as its 95 standard bars', () => {
    expect(encodeBarcode('4006381333931')?.bars).toBe(
      '10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101',
    );
  });

  it('snaps bars to a label printer’s dots, unless they would get too thin to scan', () => {
    expect(barWidth(113, 40)).toBe(0.25);
    expect(barWidth(113, 58)).toBe(0.5);
    expect(barWidth(200, 40)).toBeCloseTo(0.2);
  });

  it('warns about a code too long for its label', () => {
    expect(tooThin('SH-10023-M', 38)).toBe(true);
    expect(tooThin('SH-10023-M', 40)).toBe(false);
    expect(tooThin('4006381333931', 30)).toBe(false);
  });
});

describe('label pages', () => {
  it('prints one label a page on a roll, as many as its copies', () => {
    const { pages, labels, css } = draw([label({ copies: 2 }), label({ name: 'Cup' })]);

    expect(pages).toHaveLength(3);
    expect(labels.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Mug'),
      expect.stringContaining('Mug'),
      expect.stringContaining('Cup'),
    ]);
    expect(css).toContain('size: 40mm 30mm');
  });

  it('starts an A4 sheet at the sticker asked and goes on to the next page', () => {
    const { pages, labels, css } = draw([label({ copies: 3 })], { paper: 'sheet' }, 20);

    expect(css).toContain('size: A4');
    expect(pages.map((page) => page.querySelectorAll('.label').length)).toEqual([2, 1]);
    expect(labels[0]?.getAttribute('style')).toContain('left:73.23mm;top:243.79mm');
    expect(labels[2]?.getAttribute('style')).toContain('left:7.2mm;top:15.1mm');
  });

  it('shows the image only in the image style and what the settings turn on', () => {
    const plain = draw([label()]);

    expect(plain.images).toHaveLength(0);
    expect(plain.text).not.toContain('₮12,000');

    const full = draw([label()], { style: 'image', showPrice: true, showCode: true });

    expect(full.images[0]?.getAttribute('src')).toBe('/mug.png');
    expect(full.text).toContain('₮12,000');
    expect(full.text).toContain('MUG-1');
    expect(full.text).toContain('4006381333931');
    expect(draw([label({ imageUrl: null })], { style: 'image' }).images).toHaveLength(0);
  });

  it('keeps a scanner’s white space inside the drawing, so no edge cuts the first or last bar', () => {
    const [mug] = draw([label()]).labels;
    const svg = mug?.querySelector('svg');

    expect(svg?.getAttribute('viewBox')).toBe('-11 0 117 1');
    // 117 bars of 0.25 mm.
    expect(svg?.getAttribute('style')).toContain('width:29.25mm');
  });

  it('drops the text and image a short label has no height for, never the barcode', () => {
    const all = { style: 'image', showPrice: true, showCode: true } as const;
    const short = draw([label()], { ...all, heightMm: 10 });

    expect(short.images).toHaveLength(0);
    expect(short.text).toContain('4006381333931');
    expect(short.text).not.toContain('Mug');
    expect(short.text).not.toContain('₮12,000');

    const higher = draw([label()], { ...all, heightMm: 13 });

    expect(higher.text).toContain('Mug');
    expect(higher.text).not.toContain('₮12,000');
  });

  it('prints a name with markup as text', () => {
    const { images, text } = draw([label({ name: '<img src=x> & "co"' })]);

    expect(images).toHaveLength(0);
    expect(text).toContain('<img src=x> & "co"');
  });
});

it('uses the remaining width for a photo only when a short label can fit it beside the bars', () => {
  const short = { style: 'image', heightMm: 10 } as const;
  const fits = draw([label()], { ...short, widthMm: 44.75 });
  const narrow = draw([label()], { ...short, widthMm: 44.5 });
  expect(fits.images).toHaveLength(1);
  expect(narrow.images).toHaveLength(0);
  expect(narrow.text).toContain('4006381333931');
});
