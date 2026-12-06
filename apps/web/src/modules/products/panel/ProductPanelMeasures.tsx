import type { Product } from '@erxes/core-contract';
import { IconCurrencyDollar, IconRulerMeasure, IconWeight } from '@tabler/icons-react';
import {
  amountStep,
  fromAmountInput,
  NumberField,
  toAmountInput,
  useToast,
  useFormat,
  PanelField,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { CurrencySelect } from '~/components/RegionSelect';
import { PRODUCT_PANEL_SCOPE } from './ProductPanelFields';
import { useProductEdit } from './useProductEdit';

/** The decimals a currency's amounts have: 2 for USD (step 0.01), 0 for JPY. */
const decimalsOf = (currency: string) => Math.max(0, Math.round(-Math.log10(amountStep(currency))));

/**
 * Price as people read it (in the currency's units), with its currency on the same row. A new
 * currency keeps the amount people see: 12.50 USD becomes 12.50 EUR.
 */
export const ProductPriceRow = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const { toast } = useToast();
  const fmt = useFormat();
  const edit = useProductEdit();
  const { id, price, currency } = product;

  const savePrice = (amount: number) => {
    if (amount < 0) {
      toast({
        variant: 'destructive',
        title: t('form.price-invalid', 'Enter a price, like 12.50'),
      });

      return;
    }

    const next = fromAmountInput(String(amount), currency);

    if (next !== price) edit.mutate({ id, price: next });
  };

  return (
    <PanelField icon={IconCurrencyDollar} label={t('fields.price', 'Price')}>
      <div className="flex min-w-0 items-center gap-1">
        <div className="min-w-0 flex-1">
          <NumberField
            scope={`${PRODUCT_PANEL_SCOPE}.${id}.price`}
            value={Number(toAmountInput(price, currency))}
            // The currency is beside it, so only the amount: 4,998,000.00.
            formatValue={(next) => fmt.number(next, { decimals: decimalsOf(currency) })}
            variant="field"
            onSave={savePrice}
          />
        </div>
        <div className="w-24 flex-none">
          <CurrencySelect
            value={currency}
            variant="ghost"
            short
            onChange={(next) => {
              if (next === currency) return;
              edit.mutate({
                id,
                currency: next,
                price: fromAmountInput(toAmountInput(price, currency), next),
              });
            }}
          />
        </div>
      </div>
    </PanelField>
  );
};

type TSizeCode = 'weightGrams' | 'lengthMm' | 'widthMm' | 'heightMm';

/** A whole number of grams or millimetres; empty (or 0) clears it. */
const ProductSizeRow = ({
  product,
  code,
  label,
}: {
  product: Product;
  code: TSizeCode;
  label: string;
}) => {
  const edit = useProductEdit();
  const fmt = useFormat();
  const value = product[code];
  const Icon = code === 'weightGrams' ? IconWeight : IconRulerMeasure;

  return (
    <PanelField icon={Icon} label={label}>
      <NumberField
        scope={`${PRODUCT_PANEL_SCOPE}.${product.id}.${code}`}
        value={value ?? 0}
        formatValue={(next) => (value === null ? label : fmt.number(next))}
        variant="field"
        empty={value === null}
        onSave={(next) => {
          const size = next > 0 ? Math.round(next) : null;

          if (size !== value) edit.mutate({ id: product.id, [code]: size });
        }}
      >
        {value === null && (
          <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
      </NumberField>
    </PanelField>
  );
};

/** Weight and size, for goods (shipping and storage plugins read them). */
export const ProductSizeRows = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');

  return (
    <>
      <ProductSizeRow
        product={product}
        code="weightGrams"
        label={t('fields.weight', 'Weight (g)')}
      />
      <ProductSizeRow product={product} code="lengthMm" label={t('fields.length', 'Length (mm)')} />
      <ProductSizeRow product={product} code="widthMm" label={t('fields.width', 'Width (mm)')} />
      <ProductSizeRow product={product} code="heightMm" label={t('fields.height', 'Height (mm)')} />
    </>
  );
};
