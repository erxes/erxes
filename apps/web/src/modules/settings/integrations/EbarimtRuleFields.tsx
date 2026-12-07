import type {
  EbarimtProductRule,
  EbarimtProductRuleInput,
  EbarimtSettings,
} from '@erxes/core-contract';
import { productQueries } from '@erxes/core-contract/client';
import { EbarimtTaxType } from '@erxes/core-contract';
import { Checkbox, Input, Label, Select, SelectCategory, SelectProduct } from 'erxes-ui';
import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { pickedIds } from './pickedIds';

export const KEY_PREFIX = 'integrations.ebarimt.product-rules';

export const TAX_LABELS: Record<EbarimtTaxType, string> = {
  VAT_ABLE: 'With VAT',
  VAT_FREE: 'VAT-free',
  VAT_ZERO: '0% VAT',
  NOT_SEND: 'Left off the receipt',
};

/** The rule as the dialog edits it: every field, whichever kind is picked. */
export interface Draft {
  title: string;
  kind: EbarimtProductRule['kind'];
  productIds: string[];
  categoryIds: string[];
  excludeProductIds: string[];
  excludeCategoryIds: string[];
  settingsIds: string[];
  taxType: EbarimtTaxType;
  taxCode: string;
  taxPercent: string;
}

export const draftOf = (rule: EbarimtProductRule | null): Draft => ({
  title: rule?.title ?? '',
  kind: rule?.kind ?? 'vat',
  productIds: rule?.productIds ?? [],
  categoryIds: rule?.categoryIds ?? [],
  excludeProductIds: rule?.excludeProductIds ?? [],
  excludeCategoryIds: rule?.excludeCategoryIds ?? [],
  settingsIds: rule?.settingsIds ?? [],
  taxType: rule?.taxType ?? 'VAT_FREE',
  taxCode: rule?.taxCode ?? '',
  taxPercent: String(rule?.taxPercent ?? 1),
});

export const inputOf = ({
  taxType,
  taxCode,
  taxPercent,
  ...draft
}: Draft): EbarimtProductRuleInput =>
  draft.kind === 'vat'
    ? { ...draft, kind: 'vat', taxType, taxCode: taxCode.trim() || null }
    : { ...draft, kind: 'ctax', taxPercent: Number(taxPercent || 0) };

const Field = ({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) => (
  <div className="space-y-1.5">
    <Label>{label}</Label>
    {children}
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
  </div>
);

/** The products and categories a rule covers, or leaves out. */
const CoverFields = ({
  draft,
  onChange,
  exclude,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  exclude?: boolean;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });
  const products = exclude ? 'excludeProductIds' : 'productIds';
  const categories = exclude ? 'excludeCategoryIds' : 'categoryIds';

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={exclude ? t('exclude-products', 'Except products') : t('products', 'Products')}>
        <SelectProduct.Field
          products={productQueries}
          mode="multiple"
          value={draft[products]}
          onValueChange={(value) => onChange({ ...draft, [products]: pickedIds(value) })}
        />
      </Field>
      <Field
        label={
          exclude ? t('exclude-categories', 'Except categories') : t('categories', 'Categories')
        }
      >
        <SelectCategory.Field
          products={productQueries}
          mode="multiple"
          value={draft[categories]}
          onValueChange={(value) => onChange({ ...draft, [categories]: pickedIds(value) })}
        />
      </Field>
    </div>
  );
};

/** A `vat` rule's tax type and code, or a `ctax` rule's percent. */
const TaxFields = ({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt' });

  if (draft.kind === 'ctax') {
    return (
      <Field label={t('product-rules.tax-percent', 'City tax %')}>
        <Input
          inputMode="decimal"
          value={draft.taxPercent}
          onChange={(event) => onChange({ ...draft, taxPercent: event.target.value })}
        />
      </Field>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t('product-rules.tax-type', 'Tax type')}>
        <Select
          value={draft.taxType}
          onValueChange={(next) => {
            const taxType = EbarimtTaxType.options.find((option) => option === next);

            if (taxType) onChange({ ...draft, taxType });
          }}
        >
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            {EbarimtTaxType.options.map((taxType) => (
              <Select.Item key={taxType} value={taxType}>
                {t(`tax-type.${taxType}`, TAX_LABELS[taxType])}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      </Field>
      <Field
        label={t('product-rules.tax-code', 'Tax code')}
        hint={t(
          'product-rules.tax-code-hint',
          'The tax office’s code for a VAT-free or 0% product',
        )}
      >
        <Input
          value={draft.taxCode}
          onChange={(event) => onChange({ ...draft, taxCode: event.target.value })}
        />
      </Field>
    </div>
  );
};

/** The configs whose receipts follow the rule; none picked: every config's. */
const ConfigFields = ({
  configs,
  draft,
  onChange,
}: {
  configs: EbarimtSettings[];
  draft: Draft;
  onChange: (draft: Draft) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });
  const id = useId();

  if (configs.length < 2) return null;

  const toggle = (configId: string, on: boolean) =>
    onChange({
      ...draft,
      settingsIds: on
        ? [...draft.settingsIds, configId]
        : draft.settingsIds.filter((each) => each !== configId),
    });

  return (
    <Field
      label={t('configs', 'Configs')}
      hint={t('configs-hint', 'None picked: the receipts of every config follow it.')}
    >
      <div className="flex flex-wrap gap-4">
        {configs.map((config) => (
          <span key={config.id} className="flex items-center gap-2 text-sm">
            <Checkbox
              id={`${id}-${config.id}`}
              checked={draft.settingsIds.includes(config.id)}
              onCheckedChange={(on) => toggle(config.id, on)}
            />
            <Label htmlFor={`${id}-${config.id}`} variant="plain">
              {config.name}
            </Label>
          </span>
        ))}
      </div>
    </Field>
  );
};

/** Everything a rule asks: its title and kind, what it covers, the tax it sets and its configs. */
export const RuleFields = ({
  configs,
  draft,
  onChange,
}: {
  configs: EbarimtSettings[];
  draft: Draft;
  onChange: (draft: Draft) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('title', 'Title')}>
          <Input
            value={draft.title}
            onChange={(event) => onChange({ ...draft, title: event.target.value })}
          />
        </Field>
        <Field label={t('kind', 'Sets')}>
          <Select
            value={draft.kind}
            onValueChange={(kind) => onChange({ ...draft, kind: kind === 'ctax' ? 'ctax' : 'vat' })}
          >
            <Select.Trigger>
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="vat">{t('kind-vat', 'VAT')}</Select.Item>
              <Select.Item value="ctax">{t('kind-ctax', 'City tax')}</Select.Item>
            </Select.Content>
          </Select>
        </Field>
      </div>
      <CoverFields draft={draft} onChange={onChange} />
      <CoverFields draft={draft} onChange={onChange} exclude />
      <TaxFields draft={draft} onChange={onChange} />
      <ConfigFields configs={configs} draft={draft} onChange={onChange} />
    </div>
  );
};
