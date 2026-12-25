import type { ProductLabel } from '@erxes/core-contract';
import { Input, ScrollArea, Select } from 'erxes-ui';
import { useLabelsT } from './i18n';
import { tooThin } from './labelPage';
import { type LabelPick, nameOf, printableOf } from './usePrinted';

const COPIES_MAX = 999;

/** One product: its name, the barcode that prints and how many copies, or why it is skipped. */
const ProductRow = ({
  product,
  pick,
  width,
  onPick,
}: {
  product: ProductLabel;
  pick: LabelPick;
  width: number;
  onPick: (pick: LabelPick) => void;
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
export const ProductList = ({
  products,
  picks,
  width,
  onPick,
}: {
  products: ProductLabel[];
  picks: Record<string, LabelPick>;
  width: number;
  onPick: (id: string, pick: LabelPick) => void;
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
