import type { ProductLabelSettings } from './productLabels';

/** An A4 page, in millimetres. */
export const A4_MM = { width: 210, height: 297 } as const;

/** The smallest label a barcode still fits on, in millimetres. */
export const MIN_LABEL_MM = { width: 15, height: 10 } as const;

/** The most products one label print takes. */
export const LABEL_PRODUCTS_MAX = 1000;

/** The most labels one print has, variants and copies counted. */
export const LABELS_MAX = 5000;

type LabelPaper = Omit<ProductLabelSettings, 'style' | 'showName' | 'showPrice' | 'showCode'>;

/** One label's size in millimetres: the roll's, or what the margins and gaps leave of an A4 page. */
export const labelSizeOf = (settings: LabelPaper) => {
  if (settings.paper === 'roll') return { width: settings.widthMm, height: settings.heightMm };

  const { sheetColumns: columns, sheetRows: rows } = settings;

  const width =
    A4_MM.width - 2 * settings.sheetMarginSideMm - (columns - 1) * settings.sheetColumnGapMm;

  const height = A4_MM.height - 2 * settings.sheetMarginTopMm - (rows - 1) * settings.sheetRowGapMm;

  return { width: width / columns, height: height / rows };
};

/** Whether a barcode still fits on a label of these settings. */
export const labelFits = (settings: LabelPaper) => {
  const { width, height } = labelSizeOf(settings);

  return width >= MIN_LABEL_MM.width && height >= MIN_LABEL_MM.height;
};
