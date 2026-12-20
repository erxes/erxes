import { zodResolver } from '@hookform/resolvers/zod';
import { IconLetterCase, IconPackage, IconRuler } from '@tabler/icons-react';
import { Button, fromAmountInput, Input, PanelFormRow, useToast } from 'erxes-ui';
import { useState } from 'react';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { messageOf } from '@erxes/core-contract/client';
import { useSession } from '~/modules/auth/session';
import { NewContactForm } from '~/modules/side-panel/details/NewContactForm';
import { useCreatedPanelRecord } from '~/modules/side-panel/useCreatedPanelRecord';
import { CreateValues, useCreateValues } from '~/modules/dataExtensions/form/CreateValues';
import { isValuesError } from '~/modules/dataExtensions/values';
import { PRODUCT_CONTENT_TYPE, useOpenProduct, useProductCreate } from '../useProducts';
import { productFieldError } from './productErrors';
import {
  CategoryRow,
  CodeRow,
  newProductSchema,
  PriceRow,
  StockTrackingRow,
  type TNewProduct,
} from './ProductPanelNewRows';

/** Creates the product; a code another product has shows under Code, with a way to open that one. */
const useProductSave = (
  form: UseFormReturn<TNewProduct>,
  data: ReturnType<typeof useCreateValues>,
) => {
  const { t } = useTranslation('product');
  const { toast } = useToast();
  const create = useProductCreate();
  const showCreated = useCreatedPanelRecord(PRODUCT_CONTENT_TYPE);
  const [existingId, setExistingId] = useState<string | null>(null);

  const save = async (values: TNewProduct) => {
    setExistingId(null);

    try {
      const created = await create.mutateAsync({
        name: values.name,
        shortName: values.shortName || null,
        kind: 'goods',
        code: values.code || null,
        categoryId: values.categoryId,
        price: fromAmountInput(values.price || '0', values.currency),
        currency: values.currency,
        values: data.values,
        unit: values.unit,
        stockTracking: values.stockTracking,
      });

      showCreated(created.id);
    } catch (error) {
      if (isValuesError(error)) {
        data.failed(error);

        return;
      }

      const fieldError = productFieldError(error, t);

      if (fieldError?.field === 'code') {
        form.setError('code', { message: fieldError.message });
        setExistingId(fieldError.productId ?? null);

        return;
      }

      toast({
        variant: 'destructive',
        title: t('save-failed', 'Could not save the product'),
        description: fieldError?.message ?? messageOf(error),
      });
    }
  };

  return { save, saving: create.isPending, existingId };
};

/**
 * A product not created yet: its category, code, names, unit and price; goods until changed. Nothing is saved
 * until Create; the product then takes the draft's place, with every other field.
 */
export const ProductPanelNew = () => {
  const { t } = useTranslation('product');
  const { organization } = useSession();
  const { openProduct } = useOpenProduct();

  const form = useForm<TNewProduct>({
    resolver: zodResolver(newProductSchema(t)),
    defaultValues: {
      name: '',
      shortName: '',
      // In the member's language ("ш"), not the column's English default.
      unit: t('fields.unit-default', 'pcs'),
      price: '',
      currency: organization.currency,
      code: '',
      categoryId: null,
      stockTracking: 'none',
    },
  });

  const data = useCreateValues('core.product');
  const { save, saving, existingId } = useProductSave(form, data);
  const { errors } = form.formState;

  return (
    <NewContactForm
      form={form}
      onSave={save}
      saving={saving}
      saveLabel={t('actions.create', 'Create product')}
    >
      <CategoryRow />
      <CodeRow />
      {existingId && (
        // Under the code's input: past its label column (6.5rem) and gap.
        <Button
          type="button"
          variant="ghost"
          size="xs"
          tone="primary"
          className="ml-28 self-start"
          onClick={() => openProduct(existingId, { stack: true })}
        >
          {t('form.open-existing', 'Open that product')}
        </Button>
      )}
      <PanelFormRow
        icon={IconPackage}
        label={t('fields.name', 'Name')}
        required
        error={errors.name?.message}
      >
        <Input
          {...form.register('name')}
          placeholder={t('fields.name', 'Name')}
          variant="bordered"
          text="sm"
        />
      </PanelFormRow>
      <PanelFormRow
        icon={IconLetterCase}
        label={t('fields.short-name', 'Short name')}
        error={errors.shortName?.message}
      >
        <Input
          {...form.register('shortName')}
          placeholder={t('fields.short-name', 'Short name')}
          variant="bordered"
          text="sm"
        />
      </PanelFormRow>
      <PanelFormRow
        icon={IconRuler}
        label={t('fields.unit', 'Unit')}
        required
        error={errors.unit?.message}
      >
        <Input {...form.register('unit')} maxLength={20} variant="bordered" text="sm" />
      </PanelFormRow>
      <PriceRow />
      <StockTrackingRow />
      <CreateValues asked={data.asked} draft={data.draft} disabled={saving} />
    </NewContactForm>
  );
};
