import { type Product, ProductKind } from '@erxes/core-contract';
import {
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
  MultipleSelector,
  PopoverScoped,
  RecordTableInlineCell,
  TextField,
  PanelField,
  PanelFieldTrigger,
} from 'erxes-ui';
import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { messageOf } from '@erxes/core-contract/client';
import { ContactTextField, useEmptyText } from '~/modules/side-panel/details/ContactDetailFields';
import { TagsSelect } from '~/modules/tags/TagsSelect';
import { CategoryPicker } from '../categories/CategoryPicker';
import { pluginTitle, useInstalledPlugins } from '../useCatalogContext';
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

/** Goods or service. */
export const ProductKindRow = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const edit = useProductEdit();
  const [open, setOpen] = useState(false);

  const label = (kind: ProductKind) =>
    kind === 'goods' ? t('kind.goods', 'Goods') : t('kind.service', 'Service');

  return (
    <PanelField icon={IconTag} label={t('fields.kind', 'Kind')}>
      <PopoverScoped
        scope={`${PRODUCT_PANEL_SCOPE}.${product.id}.kind`}
        open={open}
        onOpenChange={setOpen}
      >
        <PanelFieldTrigger>{label(product.kind)}</PanelFieldTrigger>
        <RecordTableInlineCell.Content>
          <Command>
            <Command.List>
              {ProductKind.options.map((kind) => (
                <Command.Item
                  key={kind}
                  value={kind}
                  onSelect={() => {
                    if (kind !== product.kind) edit.mutate({ id: product.id, kind });
                    setOpen(false);
                  }}
                >
                  {label(kind)}
                  <Combobox.Check checked={kind === product.kind} />
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </RecordTableInlineCell.Content>
      </PopoverScoped>
    </PanelField>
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

/** "Used by": the installed plugins that list the product. */
export const ProductPluginsRow = ({ product }: { product: Product }) => {
  const { t } = useTranslation('product');
  const manage = useCanManageProducts();
  const edit = useProductEdit();
  const { plugins, error } = useInstalledPlugins();
  const options = plugins.map((plugin) => ({ value: plugin.name, label: plugin.title }));
  const inputId = useId();

  return (
    <PanelField
      icon={IconPlug}
      label={t('fields.plugins', 'Used by')}
      htmlFor={inputId}
      cell={false}
    >
      <MultipleSelector
        id={inputId}
        value={product.plugins.map((name) => ({ value: name, label: pluginTitle(plugins, name) }))}
        onChange={(chosen) =>
          edit.mutate({ id: product.id, plugins: chosen.map((option) => option.value) })
        }
        options={options}
        disabled={!manage}
        placeholder={t('form.plugins-placeholder', 'Choose the apps that sell or use it')}
        emptyIndicator={
          <p className="p-2 text-center text-sm text-muted-foreground">
            {plugins.length === 0
              ? t('form.no-plugins', 'No apps installed')
              : t('form.all-plugins-chosen', 'Every installed app is chosen')}
          </p>
        }
        hidePlaceholderWhenSelected
      />
      {error && <p className="text-xs text-destructive-text">{messageOf(error)}</p>}
    </PanelField>
  );
};
