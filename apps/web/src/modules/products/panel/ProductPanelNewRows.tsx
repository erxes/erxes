import { ProductStockTracking } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import {
  IconBarcode,
  IconCategory,
  IconCheck,
  IconCurrencyDollar,
  IconHash,
} from '@tabler/icons-react';
import { skipToken, useQuery } from '@tanstack/react-query';
import {
  amountStep,
  Button,
  Form,
  fromAmountInput,
  IconTip,
  Input,
  PanelFormRow,
  Select,
} from 'erxes-ui';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { CurrencySelect } from '~/components/RegionSelect';
import { CategoryPicker } from '../categories/CategoryPicker';
import { useStockTrackingLabel } from './ProductPanelFields';

type Translate = (key: string, defaultValue: string) => string;

/** A typed price (empty is free) with no more decimals than the currency has. */
const isPrice = (text: string, currency: string) => {
  const value = Number(text || '0');

  return (
    Number.isFinite(value) &&
    value >= 0 &&
    Math.abs(value / amountStep(currency) - fromAmountInput(text || '0', currency)) < 1e-6
  );
};

export const newProductSchema = (t: Translate) =>
  z
    .object({
      name: z
        .string()
        .trim()
        .min(1, t('form.name-required', 'Enter a name'))
        .max(200, t('form.too-long', 'Too long')),
      shortName: z.string().trim().max(100, t('form.too-long', 'Too long')),
      unit: z
        .string()
        .trim()
        .min(1, t('form.unit-required', 'Enter a unit'))
        .max(20, t('form.too-long', 'Too long')),
      price: z.string().trim(),
      currency: z.string(),
      code: z.string().trim().max(100, t('form.too-long', 'Too long')),
      categoryId: z.string().nullable(),
      stockTracking: ProductStockTracking,
    })
    .refine((values) => isPrice(values.price, values.currency), {
      path: ['price'],
      error: t('form.price-invalid', 'Enter a price, like 12.50'),
    });

export type TNewProduct = z.infer<ReturnType<typeof newProductSchema>>;

/** Where the product sits in the catalog's category tree, or none. */
export const CategoryRow = () => {
  const { t } = useTranslation('product');
  const { control } = useFormContext<TNewProduct>();

  return (
    <PanelFormRow icon={IconCategory} label={t('fields.category', 'Category')}>
      <Form.Field
        control={control}
        name="categoryId"
        render={({ field }) => (
          <CategoryPicker
            value={field.value}
            onChange={field.onChange}
            noneLabel={t('category.none', 'No category')}
            variant="bordered"
            className="h-7"
          />
        )}
      />
    </PanelFormRow>
  );
};

/** How the goods' stock is counted: in total, by lot or by serial number. */
export const StockTrackingRow = () => {
  const { t } = useTranslation('product');
  const { control } = useFormContext<TNewProduct>();
  const labelOf = useStockTrackingLabel();

  return (
    <PanelFormRow
      icon={IconBarcode}
      label={t('fields.stock-tracking', 'Stock tracking')}
      hint={t(
        'stock-tracking.help',
        'Lots keep an expiry and sell the first to expire; a serial number is one unit.',
      )}
    >
      <Form.Field
        control={control}
        name="stockTracking"
        render={({ field }) => (
          <Select value={field.value} onValueChange={field.onChange}>
            <Select.Trigger variant="bordered">
              <Select.Value />
            </Select.Trigger>
            <Select.Content align="start">
              {ProductStockTracking.options.map((tracking) => (
                <Select.Item key={tracking} value={tracking} className="h-7">
                  {labelOf(tracking)}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        )}
      />
    </PanelFormRow>
  );
};

/** The price as people type it, in the currency beside it (the organisation's to start). */
export const PriceRow = () => {
  const { t } = useTranslation('product');
  const { control, register, formState } = useFormContext<TNewProduct>();
  const currency = useWatch({ control, name: 'currency' });

  return (
    <PanelFormRow
      icon={IconCurrencyDollar}
      label={t('fields.price', 'Price')}
      error={formState.errors.price?.message}
    >
      <div className="flex gap-1">
        <Input
          {...register('price')}
          type="number"
          min={0}
          step={amountStep(currency)}
          inputMode="decimal"
          placeholder="0"
          variant="bordered"
          text="sm"
        />
        <Form.Field
          control={control}
          name="currency"
          render={({ field }) => (
            <div className="w-24 flex-none">
              <CurrencySelect
                value={field.value}
                onChange={field.onChange}
                variant="bordered"
                short
              />
            </div>
          )}
        />
      </div>
    </PanelFormRow>
  );
};

/**
 * The code, with the category's next one as a suggestion (its highest code plus 1, as 3.x
 * did): it shows in the empty box, and the check button beside takes it.
 */
export const CodeRow = () => {
  const { t } = useTranslation('product');
  const { control, register, setValue, formState } = useFormContext<TNewProduct>();
  const [categoryId, code] = useWatch({ control, name: ['categoryId', 'code'] });

  const { data } = useQuery(
    orpc.products.nextCode.queryOptions({
      input: categoryId ? { categoryId } : skipToken,
    }),
  );

  const suggested = data?.code ?? null;
  const canUse = Boolean(suggested) && !code.trim();

  return (
    <PanelFormRow
      icon={IconHash}
      label={t('fields.code', 'Code')}
      error={formState.errors.code?.message}
    >
      <div className="flex gap-1">
        <Input
          {...register('code')}
          placeholder={suggested ?? t('fields.code', 'Code')}
          variant="bordered"
          text="sm"
        />
        {canUse && suggested && (
          <IconTip label={t('form.use-suggested-code', 'Use {{code}}', { code: suggested })}>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-8 shrink-0"
              aria-label={t('form.use-suggested-code', 'Use {{code}}', { code: suggested })}
              onClick={() => setValue('code', suggested, { shouldDirty: true })}
            >
              <IconCheck />
            </Button>
          </IconTip>
        )}
      </div>
    </PanelFormRow>
  );
};
