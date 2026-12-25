import type { ProductLabelSettings } from '@erxes/core-contract';
import { A4_MM, labelSizeOf } from '@erxes/core-contract';
import { escapeHtml } from '~/lib/escapeHtml';
import { encodeBarcode } from './barcode';

/** One product's label, as it prints. */
export interface PrintedLabel {
  name: string;
  code: string | null;
  /** Written out in its currency. */
  price: string;
  imageUrl: string | null;
  barcode: string;
  copies: number;
}

type Encoded = NonNullable<ReturnType<typeof encodeBarcode>>;

/** One dot of a common label printer (203 dpi), in millimetres. */
const DOT_MM = 0.125;

/** The thinnest bar worth snapping to dots, and the widest a label needs. */
const SNAP_MM = 0.25;
const WIDEST_MM = 0.5;

/** Bars thinner than this don't scan reliably from a common label printer. */
const THINNEST_MM = 0.24;

const PADDING_MM = 1.5;

/** The space between a label's rows. */
const GAP_MM = 0.4;

/** The lowest bars a scanner still catches; text and an image that would leave less are dropped. */
const LOWEST_BARS_MM = 4;

/** The share of a label's height an image above the barcode takes. */
const TOP_IMAGE = 0.38;

/** The narrowest image worth a column beside the barcode; else it goes above. */
const SIDE_IMAGE_MM = 14;

/** How wide one bar is, for a barcode `total` bars wide in `width` millimetres. */
export const barWidth = (total: number, width: number) => {
  const fits = Math.min(width / total, WIDEST_MM);

  return fits < SNAP_MM ? fits : Math.floor(fits / DOT_MM) * DOT_MM;
};

/** Whether the barcode gets too thin to scan on a label this wide. */
export const tooThin = (barcode: string, width: number) => {
  const encoded = encodeBarcode(barcode);

  return !!encoded && barWidth(encoded.total, width) < THINNEST_MM;
};

/**
 * The bars, with their white space in the drawing: a printer's rounding would otherwise cut the
 * first or last bar at its edge, and the barcode wouldn't scan.
 */
const barcodeSvg = ({ bars, quiet, total }: Encoded, width: number) => {
  const path = [...bars.matchAll(/1+/g)]
    .map(({ index, 0: run }) => `M${index} 0h${run.length}v1h-${run.length}z`)
    .join('');

  const drawn = Number((total * barWidth(total, width)).toFixed(3));

  return `<div class="bars"><svg viewBox="${-quiet} 0 ${total} 1" preserveAspectRatio="none" shape-rendering="crispEdges" style="width:${drawn}mm"><path d="${path}"/></svg></div>`;
};

const fontOf = (height: number) => Math.min(Math.max(height * 0.09, 1.9), 3.4);

const lineOf = (height: number) => fontOf(height) * 1.2;

const nameLinesOf = (height: number) => (height < 25 ? 1 : 2);

/** What a label this high has left for text and an image once the bars and their number are in. */
const roomOf = (height: number) =>
  height - 2 * PADDING_MM - lineOf(height) - GAP_MM - LOWEST_BARS_MM;

/** The name, then the code and price, each where the label is high enough for it. */
const textOf = (label: PrintedLabel, settings: ProductLabelSettings, height: number) => {
  const room = roomOf(height);
  const nameHeight = settings.showName ? nameLinesOf(height) * lineOf(height) + GAP_MM : 0;
  const nameFits = settings.showName && nameHeight <= room;
  const smallFits = nameHeight + lineOf(height) + GAP_MM <= room;

  const small = [settings.showCode && label.code, settings.showPrice && label.price]
    .filter((text) => typeof text === 'string')
    .map((text, index, all) =>
      settings.showPrice && index === all.length - 1
        ? `<b>${escapeHtml(text)}</b>`
        : `<span>${escapeHtml(text)}</span>`,
    )
    .join('');

  return [
    nameFits ? `<div class="name">${escapeHtml(label.name)}</div>` : '',
    small && smallFits ? `<div class="small">${small}</div>` : '',
  ].join('');
};

/** What is inside one label: the image beside the text and barcode where there is room, else above. */
const labelBody = (label: PrintedLabel, settings: ProductLabelSettings) => {
  const encoded = encodeBarcode(label.barcode);

  if (!encoded) return '';

  const { width, height } = labelSizeOf(settings);
  const text = textOf(label, settings, height);
  const number = `<div class="number">${escapeHtml(label.barcode)}</div>`;
  const free = Math.min(width - PADDING_MM - encoded.total * SNAP_MM, width * 0.4);
  const beside = free >= SIDE_IMAGE_MM;
  const above = (height - 2 * PADDING_MM) * TOP_IMAGE + GAP_MM <= roomOf(height);

  const image =
    settings.style === 'image' && label.imageUrl && (beside || above)
      ? `<img src="${escapeHtml(label.imageUrl)}" alt="">`
      : '';

  if (!image) return `${text}${barcodeSvg(encoded, width)}${number}`;

  if (!beside) {
    return `<div class="top">${image}<div class="text">${text}</div></div>${barcodeSvg(encoded, width)}${number}`;
  }

  return `<div class="side"><div class="picture" style="width:${free.toFixed(2)}mm">${image}</div><div class="column">${text}${barcodeSvg(encoded, width - free - PADDING_MM)}${number}</div></div>`;
};

/** One page's size in millimetres: a roll's label, or A4. */
const pageSizeOf = (settings: ProductLabelSettings) =>
  settings.paper === 'roll' ? labelSizeOf(settings) : A4_MM;

const style = (settings: ProductLabelSettings) => {
  const { width, height } = labelSizeOf(settings);
  const page = settings.paper === 'roll' ? `${width}mm ${height}mm` : 'A4';
  const box = pageSizeOf(settings);

  return `
@page { size: ${page}; margin: 0; }
* { box-sizing: border-box; margin: 0; }
.page { background: #fff; color: #000; font: ${fontOf(height).toFixed(2)}mm/1.2 Arial, "Noto Sans", sans-serif; position: relative; width: ${box.width}mm; height: ${box.height}mm; overflow: hidden; }
.page + .page { break-before: page; }
.label { position: absolute; width: ${width.toFixed(2)}mm; height: ${height.toFixed(2)}mm; padding: ${PADDING_MM}mm 0; overflow: hidden; display: flex; flex-direction: column; gap: ${GAP_MM}mm; text-align: center; }
.name { padding: 0 ${PADDING_MM}mm; font-weight: 600; overflow: hidden; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: ${nameLinesOf(height)}; flex: none; }
.small { padding: 0 ${PADDING_MM}mm; display: flex; justify-content: center; gap: 1.5mm; white-space: nowrap; flex: none; }
.bars { flex: 1; min-height: 0; display: flex; justify-content: center; }
.bars svg { display: block; height: 100%; flex: none; }
.number { font-family: "Courier New", monospace; font-weight: 600; white-space: nowrap; flex: none; }
img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; }
.top { display: flex; flex: none; height: ${TOP_IMAGE * 100}%; align-items: center; padding-left: ${PADDING_MM}mm; }
.top img { height: 100%; max-width: 40%; }
.top .text { flex: 1; min-width: 0; }
.side { flex: 1; min-height: 0; display: flex; padding-left: ${PADDING_MM}mm; }
.picture { flex: none; display: flex; align-items: center; justify-content: center; }
.column { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: ${GAP_MM}mm; }`;
};

/** Where each label goes: its page, and its place on it in millimetres. */
const placeOf = (index: number, settings: ProductLabelSettings, width: number, height: number) => {
  if (settings.paper === 'roll') return { page: index, left: 0, top: 0 };

  const { sheetColumns: columns, sheetRows: rows } = settings;
  const row = Math.floor(index / columns) % rows;

  return {
    page: Math.floor(index / (columns * rows)),
    left: settings.sheetMarginSideMm + (index % columns) * (width + settings.sheetColumnGapMm),
    top: settings.sheetMarginTopMm + row * (height + settings.sheetRowGapMm),
  };
};

/** Millimetres to a hundredth, without trailing zeros. */
const mm = (value: number) => `${Number(value.toFixed(2))}mm`;

/** How many stickers an A4 sheet has. */
export const stickersOf = ({ sheetColumns, sheetRows }: ProductLabelSettings) =>
  sheetColumns * sheetRows;

/**
 * The labels laid out in pages: one a page on a roll, or on A4 sheets from sticker `startAt`
 * (1 is the first) of the first sheet. `maxPages` stops there.
 */
const layOut = (
  labels: PrintedLabel[],
  settings: ProductLabelSettings,
  startAt: number,
  maxPages: number,
) => {
  const { width, height } = labelSizeOf(settings);
  const pages: string[][] = [];
  let index = settings.paper === 'sheet' ? startAt - 1 : 0;

  for (const label of labels) {
    const body = labelBody(label, settings);

    for (let copy = 0; copy < label.copies; copy += 1) {
      const { page, left, top } = placeOf(index, settings, width, height);

      if (page >= maxPages) return pages;

      (pages[page] ??= []).push(
        `<div class="label" style="left:${mm(left)};top:${mm(top)}">${body}</div>`,
      );
      index += 1;
    }
  }

  return pages;
};

const pagesHtml = (pages: string[][]) =>
  pages.map((page) => `<div class="page">${page.join('')}</div>`).join('');

/** The labels as a whole HTML page for `printHtml`. */
export const labelPage = (
  labels: PrintedLabel[],
  settings: ProductLabelSettings,
  { startAt = 1 }: { startAt?: number } = {},
) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>Labels</title><style>${style(settings)}</style></head><body>${pagesHtml(layOut(labels, settings, startAt, Infinity))}</body></html>`;

/** A CSS pixel, in millimetres. */
const PIXEL_MM = 25.4 / 96;

/** The first page as it prints, scaled to fit `box` (in pixels) on the screen, and its size there. */
export const labelPreview = (
  labels: PrintedLabel[],
  settings: ProductLabelSettings,
  { startAt, box }: { startAt: number; box: { width: number; height: number } },
) => {
  const page = pageSizeOf(settings);
  const [width, height] = [page.width / PIXEL_MM, page.height / PIXEL_MM];
  const zoom = Math.min(box.width / width, box.height / height);

  return {
    css: `${style(settings)}\n.page { zoom: ${zoom.toFixed(4)}; }`,
    html: pagesHtml(layOut(labels, settings, startAt, 1)),
    width: Math.round(width * zoom),
    height: Math.round(height * zoom),
  };
};
