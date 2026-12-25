import type { ProductLabel, ProductLabelSettings } from '@erxes/core-contract';
import { LABEL_PRODUCTS_MAX, LABELS_MAX, labelSizeOf } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconPrinter } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Dialog, Input, Label, type PrintProductLabelsProps, printHtml } from 'erxes-ui';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useCanManageProducts } from '../useProducts';
import { useLabelsT } from './i18n';
import { PaperField, SizeField, StyleField } from './LabelFields';
import { labelPage, stickersOf } from './labelPage';
import { LabelPreview } from './LabelPreview';
import { ProductList } from './ProductList';
import { useLabelSettings } from './useLabelSettings';
import { type LabelPick, usePrinted } from './usePrinted';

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
  const tooMany = count > LABELS_MAX;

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
      {tooMany && (
        <p role="alert" className="text-xs text-destructive-text">
          {t('too-many-labels', { max: LABELS_MAX })}
        </p>
      )}
      <Button variant="outline" onClick={onDone}>
        {t('cancel')}
      </Button>
      <Button disabled={!count || tooMany} onClick={onPrint}>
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
  const [picks, setPicks] = useState<Record<string, LabelPick>>({});
  const labels = usePrinted(products, picks);
  const count = labels.reduce((total, label) => total + label.copies, 0);
  const { width } = labelSizeOf(settings);
  // A smaller sheet picked after the sticker was typed starts at its last one.
  const startAt = Math.min(start, stickersOf(settings));

  const change = (next: Partial<ProductLabelSettings>) =>
    setChanges((current) => ({ ...current, ...next }));

  const pickFor = (id: string, pick: LabelPick) =>
    setPicks((current) => ({ ...current, [id]: pick }));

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
