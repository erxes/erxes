import type { ProductLabel, ProductLabelSettings } from '@erxes/core-contract';
import { LABEL_PRODUCTS_MAX, labelSizeOf } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconPrinter } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Dialog,
  Input,
  Label,
  type PrintProductLabelsProps,
  printHtml,
  ScrollArea,
  Select,
  useMoney,
} from 'erxes-ui';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { fileDownloadUrl } from '~/lib/files';
import { paths } from '~/lib/paths';
import { useCanManageProducts } from '../useProducts';
import { barcodeFormat } from './barcode';
import { useLabelsT } from './i18n';
import { PaperField, SizeField, StyleField } from './LabelFields';
import { labelPage, type PrintedLabel, stickersOf, tooThin } from './labelPage';
import { LabelPreview } from './LabelPreview';
import { useLabelSettings } from './useLabelSettings';

const COPIES_MAX = 999;

/** What the member picked for one product; the first barcode, once, until then. */
interface Pick {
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
const nameOf = ({ name, variantOptions }: ProductLabel) => {
  const words = wordsOf(name);

  return [
    name,
    ...Object.values(variantOptions).filter((value) => !words.includes(wordsOf(value))),
  ].join(', ');
};

const printableOf = (product: ProductLabel) =>
  product.barcodes.filter((barcode) => barcodeFormat(barcode));

/** One product: its name, the barcode that prints and how many copies, or why it is skipped. */
const ProductRow = ({
  product,
  pick,
  width,
  onPick,
}: {
  product: ProductLabel;
  pick: Pick;
  width: number;
  onPick: (pick: Pick) => void;
}) => {
  const t = useLabelsT();
  const name = nameOf(product);
  const barcodes = printableOf(product);
  const barcode = pick.barcode ?? barcodes[0];

  return (
    <li className="flex items-center gap-3 py-1.5 text-sm">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{name}</p>
        {!barcode && (
          <p className="text-xs text-muted-foreground">
            {product.barcodes.length ? t('unreadable') : t('no-barcode')}
          </p>
        )}
        {barcode && barcodes.length === 1 && (
          <p className="truncate font-mono text-xs text-muted-foreground">{barcode}</p>
        )}
        {barcode && barcodes.length > 1 && (
          <Select value={barcode} onValueChange={(next) => onPick({ ...pick, barcode: next })}>
            <Select.Trigger variant="bordered" aria-label={t('barcode-of', { name })}>
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {barcodes.map((item) => (
                <Select.Item key={item} value={item}>
                  {item}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        )}
        {barcode && tooThin(barcode, width) && (
          <p className="text-xs text-warning-text">{t('too-thin')}</p>
        )}
      </div>
      {barcode && (
        <Input.Number
          aria-label={t('copies-of', { name })}
          value={pick.copies ?? 1}
          min={0}
          max={COPIES_MAX}
          scale={0}
          className="w-16 flex-none"
          onChange={(copies) => onPick({ ...pick, copies: copies || 0 })}
        />
      )}
    </li>
  );
};

/** The products picked, each with its copies. */
const ProductList = ({
  products,
  picks,
  width,
  onPick,
}: {
  products: ProductLabel[];
  picks: Record<string, Pick>;
  width: number;
  onPick: (id: string, pick: Pick) => void;
}) => {
  const t = useLabelsT();

  return (
    <div>
      <div className="flex justify-between border-b pb-1 text-xs text-muted-foreground">
        <span>{t('product')}</span>
        <span className="w-16">{t('copies')}</span>
      </div>
      <ScrollArea className="h-56">
        <ul className="divide-y pr-2">
          {products.map((product) => (
            <ProductRow
              key={product.id}
              product={product}
              pick={picks[product.id] ?? {}}
              width={width}
              onPick={(pick) => onPick(product.id, pick)}
            />
          ))}
        </ul>
      </ScrollArea>
    </div>
  );
};

/** The first free sticker of the first A4 sheet. */
const StartField = ({
  value,
  max,
  onChange,
}: {
  value: number;
  max: number;
  onChange: (value: number) => void;
}) => {
  const t = useLabelsT();
  const id = useId();

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t('start-at')}</Label>
      <Input.Number
        id={id}
        value={value}
        min={1}
        max={max}
        scale={0}
        className="max-w-24"
        onChange={(next) => onChange(next || 1)}
      />
      <p className="text-xs text-muted-foreground">{t('start-hint')}</p>
    </div>
  );
};

/** What prints: each product with a barcode, as its row says. */
const usePrinted = (products: ProductLabel[], picks: Record<string, Pick>): PrintedLabel[] => {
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

const PrintFooter = ({
  count,
  onPrint,
  onDone,
}: {
  count: number;
  onPrint: () => void;
  onDone: () => void;
}) => {
  const t = useLabelsT();
  const manage = useCanManageProducts();

  return (
    <Dialog.Footer className="items-center">
      {manage && (
        <Link
          to={paths.products.labels}
          className="text-sm text-muted-foreground hover:text-foreground sm:mr-auto"
          onClick={onDone}
        >
          {t('defaults')}
        </Link>
      )}
      <Button variant="outline" onClick={onDone}>
        {t('cancel')}
      </Button>
      <Button disabled={!count} onClick={onPrint}>
        <IconPrinter />
        {t('print', { count })}
      </Button>
    </Dialog.Footer>
  );
};

const PrintForm = ({
  products,
  defaults,
  onDone,
}: {
  products: ProductLabel[];
  defaults: ProductLabelSettings;
  onDone: () => void;
}) => {
  const t = useLabelsT();
  const [changes, setChanges] = useState<Partial<ProductLabelSettings>>({});
  const settings = { ...defaults, ...changes };
  const [start, setStart] = useState(1);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const labels = usePrinted(products, picks);
  const count = labels.reduce((total, label) => total + label.copies, 0);
  const { width } = labelSizeOf(settings);
  // A smaller sheet picked after the sticker was typed starts at its last one.
  const startAt = Math.min(start, stickersOf(settings));

  const change = (next: Partial<ProductLabelSettings>) =>
    setChanges((current) => ({ ...current, ...next }));

  const pickFor = (id: string, pick: Pick) => setPicks((current) => ({ ...current, [id]: pick }));

  return (
    <>
      <div className="grid min-h-0 gap-6 md:grid-cols-5">
        <div className="min-w-0 space-y-4 md:col-span-3">
          <StyleField settings={settings} onChange={change} />
          <PaperField settings={settings} onChange={change} />
          <SizeField settings={settings} own={defaults} onChange={change} />
          {settings.paper === 'sheet' && (
            <StartField value={startAt} max={stickersOf(settings)} onChange={setStart} />
          )}
          <ProductList products={products} picks={picks} width={width} onPick={pickFor} />
        </div>
        <div className="md:col-span-2">
          {labels.length ? (
            <LabelPreview labels={labels} settings={settings} startAt={startAt} />
          ) : (
            <p className="text-sm text-muted-foreground">{t('none')}</p>
          )}
        </div>
      </div>
      <PrintFooter
        count={count}
        onPrint={() => void printHtml(labelPage(labels, settings, { startAt }))}
        onDone={onDone}
      />
    </>
  );
};

/**
 * Prints barcode labels for the products, on a label roll or A4 stickers. It starts from the
 * organisation's settings; what is changed here holds for this print. Plugins open it as
 * erxes-ui's `PrintProductLabels`.
 */
export const PrintLabels = ({ productIds, open, onOpenChange }: PrintProductLabelsProps) => {
  const t = useLabelsT();
  const settings = useLabelSettings();
  const tooMany = productIds.length > LABEL_PRODUCTS_MAX;

  const products = useQuery(
    orpc.productLabels.list.queryOptions({
      input: { ids: productIds },
      enabled: open && !tooMany,
    }),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="max-w-4xl">
        <Dialog.HeaderCombined title={t('title')} description={t('description')} />
        {tooMany ? (
          <p className="text-sm">{t('too-many', { max: LABEL_PRODUCTS_MAX })}</p>
        ) : (
          <QueryState query={settings}>
            {(defaults) => (
              <QueryState query={products}>
                {({ data }) => (
                  <PrintForm
                    products={data}
                    defaults={defaults}
                    onDone={() => onOpenChange(false)}
                  />
                )}
              </QueryState>
            )}
          </QueryState>
        )}
      </Dialog.Content>
    </Dialog>
  );
};
