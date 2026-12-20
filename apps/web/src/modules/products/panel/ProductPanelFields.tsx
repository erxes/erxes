import { type Product, ProductKind, ProductStockTracking } from '@erxes/core-contract';
import {
  IconBarcode,
  IconCategory,
  IconHash,
  IconLetterCase,
  IconPackage,
  IconPlug,
  IconPlus,
  IconRuler,
  IconTag,
} from '@tabler/icons-react';
import {
  Combobox,
  Command,
  PopoverScoped,
  RecordTableInlineCell,
  TextField,
  PanelField,
  PanelFieldTrigger,
} from 'erxes-ui';
import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContactTextField, useEmptyText } from '~/modules/side-panel/details/ContactDetailFields';
import { TagsSelect } from '~/modules/tags/TagsSelect';
import { CategoryPicker } from '../categories/CategoryPicker';
import { PluginsSelect } from '../PluginsSelect';
import { useCanManageProducts } from '../useProducts';
import { useProductEdit } from './useProductEdit';

// Hotkey scopes; each field adds the product id, so stacked panels never share one.
export const PRODUCT_PANEL_SCOPE = 'product-panel';

/**
 * Read only for members without `products.manage`: every control inside is
 * disabled, its value still drawn as it is.
 */
export const ProductFieldset = ({ children }: { children: ReactNode }) => {
  const manage = useCanManageProducts();

  return (
    <fieldset
      disabled={!manage}
      className="contents [&_button:disabled]:cursor-default [&_button:disabled]:opacity-100"
    >
      {children}
    </fieldset>
  );
};

/** Edits the product's name in place, in the panel's top bar. */
export const ProductPanelName = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const edit = useProductEdit();

  return (
    <TextField
      scope={`${PRODUCT_PANEL_SCOPE}.${product.id}.name`}
      value={product.name}
      placeholder={t('fields.name', 'Name')}
      variant="title"
      onSave={(name) => {
        const next = name.trim();

        if (next && next !== product.name) edit.mutate({ id: product.id, name: next });
      }}
    />
  );
};

/** One of a few values, picked from a list in place; `onPick` runs only for a change. */
const ChoiceRow = <T extends string>({
  product,
  code,
  icon,
  label,
  options,
  value,
  labelOf,
  onPick,
}: {
  product: Product;
  code: string;
  icon: typeof IconTag;
  label: string;
  options: readonly T[];
  value: T;
  labelOf: (option: T) => string;
  onPick: (option: T) => void;
}) => {
  const [open, setOpen] = useState(false);

  return (
    <PanelField icon={icon} label={label}>
      <PopoverScoped
        scope={`${PRODUCT_PANEL_SCOPE}.${product.id}.${code}`}
        open={open}
        onOpenChange={setOpen}
      >
        <PanelFieldTrigger>{labelOf(value)}</PanelFieldTrigger>
        <RecordTableInlineCell.Content>
          <Command>
            <Command.List>
              {options.map((option) => (
                <Command.Item
                  key={option}
                  value={option}
                  onSelect={() => {
                    if (option !== value) onPick(option);
                    setOpen(false);
                  }}
                >
                  {labelOf(option)}
                  <Combobox.Check checked={option === value} />
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </RecordTableInlineCell.Content>
      </PopoverScoped>
    </PanelField>
  );
};

/** Goods or service. */
export const ProductKindRow = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const edit = useProductEdit();

  return (
    <ChoiceRow
      product={product}
      code="kind"
      icon={IconTag}
      label={t('fields.kind', 'Kind')}
      options={ProductKind.options}
      value={product.kind}
      labelOf={(kind) =>
        kind === 'goods' ? t('kind.goods', 'Goods') : t('kind.service', 'Service')
      }
      onPick={(kind) => edit.mutate({ id: product.id, kind })}
    />
  );
};

/** How stock is counted, in the member's words: in total, by lot or by serial number. */
export const useStockTrackingLabel = () => {
  const { t } = useTranslation('product');

  return (tracking: ProductStockTracking) =>
    ({
      none: t('stock-tracking.none', 'None'),
      lot: t('stock-tracking.lot', 'By lot'),
      serial: t('stock-tracking.serial', 'By serial number'),
    })[tracking];
};

/** Whether the goods' stock is counted by lot (with expiry) or serial number, and what that means. */
export const ProductStockTrackingRow = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const edit = useProductEdit();
  const labelOf = useStockTrackingLabel();

  return (
    <>
      <ChoiceRow
        product={product}
        code="stockTracking"
        icon={IconBarcode}
        label={t('fields.stock-tracking', 'Stock tracking')}
        options={ProductStockTracking.options}
        value={product.stockTracking}
        labelOf={labelOf}
        onPick={(stockTracking) => edit.mutate({ id: product.id, stockTracking })}
      />
      <p className="px-1 pb-1 text-xs text-muted-foreground">
        {t(
          'stock-tracking.help',
          'Lots keep an expiry and sell the first to expire; a serial number is one unit.',
        )}
      </p>
    </>
  );
};

type TTextCode = 'name' | 'code' | 'shortName' | 'unit';

const TEXT_FIELD_ICONS: Record<TTextCode, typeof IconHash> = {
  name: IconPackage,
  code: IconHash,
  shortName: IconLetterCase,
  unit: IconRuler,
};

/** One text field of the product, saved without touching the others; the name and unit can't be empty. */
export const ProductTextRow = ({
  product,
  code,
  label,
  action,
}: {
  product: Product;
  code: TTextCode;
  label: string;
  /** A button after the value, like the unit's `+` for a sub unit. */
  action?: ReactNode;
}) => {
  const edit = useProductEdit();
  const empty = useEmptyText();

  const save = (next: string | null) => {
    if (code === 'name' || code === 'unit') {
      if (next) edit.mutate({ id: product.id, [code]: next });

      return;
    }

    edit.mutate({ id: product.id, [code]: next });
  };

  const field = (
    <ContactTextField
      scope={`${PRODUCT_PANEL_SCOPE}.${product.id}.${code}`}
      value={product[code] ?? ''}
      placeholder={empty}
      icon={TEXT_FIELD_ICONS[code]}
      onSave={save}
    />
  );

  return (
    <PanelField icon={TEXT_FIELD_ICONS[code]} label={label}>
      {action ? (
        <div className="flex min-w-0 items-center gap-1">
          <div className="min-w-0 flex-1">{field}</div>
          {action}
        </div>
      ) : (
        field
      )}
    </PanelField>
  );
};

export const ProductCategoryRow = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const edit = useProductEdit();

  return (
    <PanelField icon={IconCategory} label={t('fields.category', 'Category')}>
      <CategoryPicker
        value={product.categoryId}
        noneLabel={t('category.none', 'No category')}
        // Drawn like the panel's other cells: no border until hovered.
        variant="ghost"
        onChange={(categoryId) => {
          if (categoryId !== product.categoryId) edit.mutate({ id: product.id, categoryId });
        }}
      />
    </PanelField>
  );
};

/** The product's tags, picked in place; a new tag can be made from the picker. */
export const ProductTagsRow = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const edit = useProductEdit();

  return (
    <TagsSelect.InlineCell
      type="product"
      scope={`${PRODUCT_PANEL_SCOPE}.${product.id}.tags`}
      value={product.tagIds}
      onValueChange={(tagIds) => edit.mutate({ id: product.id, tagIds })}
      maxVisible={3}
      className="rounded-sm"
      label={t('fields.tags', 'Tags')}
      placeholder={
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <IconPlus className="size-3.5" aria-hidden="true" />
          {t('form.add-tags', 'Add tags')}
        </span>
      }
    />
  );
};

/**
 * "Used by": the installed plugins that list the product. A member adds one; an installed one
 * stays until the plugin itself stops using the product (its records may name it).
 */
export const ProductPluginsRow = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const manage = useCanManageProducts();
  const edit = useProductEdit();
  const inputId = useId();

  return (
    <PanelField
      icon={IconPlug}
      label={t('fields.plugins', 'Used by')}
      htmlFor={inputId}
      cell={false}
    >
      <PluginsSelect
        id={inputId}
        value={product.plugins}
        onChange={(plugins) => edit.mutate({ id: product.id, plugins })}
        disabled={!manage}
        keepInstalled
        placeholder={t('form.plugins-placeholder', 'Choose the apps that sell or use it')}
      />
    </PanelField>
  );
};
