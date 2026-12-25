import { labelSizeOf, type ProductLabelSettings } from '@erxes/core-contract';
import { IconBarcode, IconPhoto, IconSticker, IconTicket } from '@tabler/icons-react';
import { Select, useFormat } from 'erxes-ui';
import { Segmented } from '~/components/Segmented';
import { useLabelsT } from './i18n';
import { stickersOf } from './labelPage';

interface FieldProps {
  settings: ProductLabelSettings;
  onChange: (change: Partial<ProductLabelSettings>) => void;
}

/** Barcode only, or with the product's main image. */
export const StyleField = ({ settings, onChange }: FieldProps) => {
  const t = useLabelsT();

  return (
    <Segmented
      label={t('style')}
      value={settings.style}
      options={[
        { value: 'barcode', label: t('barcode'), icon: IconBarcode },
        { value: 'image', label: t('image'), icon: IconPhoto },
      ]}
      onChange={(style) => onChange({ style })}
    />
  );
};

/** A label printer's roll, or A4 sticker sheets. */
export const PaperField = ({ settings, onChange }: FieldProps) => {
  const t = useLabelsT();

  return (
    <Segmented
      label={t('paper')}
      value={settings.paper}
      options={[
        { value: 'roll', label: t('roll'), icon: IconTicket },
        { value: 'sheet', label: t('sheet'), icon: IconSticker },
      ]}
      onChange={(paper) => onChange({ paper })}
    />
  );
};

type Roll = Pick<ProductLabelSettings, 'widthMm' | 'heightMm'>;

type Sheet = Pick<
  ProductLabelSettings,
  | 'sheetColumns'
  | 'sheetRows'
  | 'sheetMarginTopMm'
  | 'sheetMarginSideMm'
  | 'sheetColumnGapMm'
  | 'sheetRowGapMm'
>;

const ROLLS: Roll[] = [
  { widthMm: 58, heightMm: 40 },
  { widthMm: 40, heightMm: 30 },
  { widthMm: 30, heightMm: 20 },
];

const sheet = (
  [sheetColumns, sheetRows]: [number, number],
  [sheetMarginTopMm, sheetMarginSideMm]: [number, number],
  sheetColumnGapMm = 0,
): Sheet => ({
  sheetColumns,
  sheetRows,
  sheetMarginTopMm,
  sheetMarginSideMm,
  sheetColumnGapMm,
  sheetRowGapMm: 0,
});

/** The sticker sheets most sold: 21, 24, 40 and 65 a page. */
const SHEETS: Sheet[] = [
  sheet([3, 7], [15.1, 7.2], 2.5),
  sheet([3, 8], [0.5, 0]),
  sheet([4, 10], [0, 0]),
  sheet([5, 13], [10.7, 4.75], 2.5),
];

const sizeKey = (settings: ProductLabelSettings) =>
  settings.paper === 'roll'
    ? [settings.widthMm, settings.heightMm].join(':')
    : [
        settings.sheetColumns,
        settings.sheetRows,
        settings.sheetMarginTopMm,
        settings.sheetMarginSideMm,
        settings.sheetColumnGapMm,
        settings.sheetRowGapMm,
      ].join(':');

/**
 * The common sizes for the paper in use, and `own`, the organisation's own when it isn't one of
 * them. Picking one fills in its measures.
 */
export const SizeField = ({
  settings,
  own = settings,
  onChange,
}: FieldProps & { own?: ProductLabelSettings }) => {
  const t = useLabelsT();
  const { number } = useFormat();

  const common = (settings.paper === 'roll' ? ROLLS : SHEETS).map((size) => ({
    ...settings,
    ...size,
  }));

  const options = new Map(
    [...common, { ...own, paper: settings.paper }, settings].map((size) => [sizeKey(size), size]),
  );

  const labelOf = (size: ProductLabelSettings) => {
    const { width, height } = labelSizeOf(size);

    const measures = {
      width: number(width, { maxDecimals: 1 }),
      height: number(height, { maxDecimals: 1 }),
    };

    return size.paper === 'roll'
      ? t('roll-size', measures)
      : t('sheet-size', { ...measures, count: stickersOf(size) });
  };

  const pick = (key: string) => {
    const size = options.get(key);

    if (!size) return;

    onChange(
      size.paper === 'roll'
        ? { widthMm: size.widthMm, heightMm: size.heightMm }
        : {
            sheetColumns: size.sheetColumns,
            sheetRows: size.sheetRows,
            sheetMarginTopMm: size.sheetMarginTopMm,
            sheetMarginSideMm: size.sheetMarginSideMm,
            sheetColumnGapMm: size.sheetColumnGapMm,
            sheetRowGapMm: size.sheetRowGapMm,
          },
    );
  };

  return (
    <Select value={sizeKey(settings)} onValueChange={pick}>
      <Select.Trigger
        variant="bordered"
        aria-label={settings.paper === 'roll' ? t('size') : t('layout')}
      >
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        {[...options].map(([key, size]) => (
          <Select.Item key={key} value={key}>
            {labelOf(size)}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};
