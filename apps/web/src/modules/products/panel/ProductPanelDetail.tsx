import type { Product, ProductWithValues } from '@erxes/core-contract';
import { useTranslation } from 'react-i18next';
import {
  PanelDescriptionEditor,
  PanelDescriptionField,
  PanelSection,
  usePanelExpanded,
} from 'erxes-ui';
import { useCanManageProducts } from '../useProducts';
import {
  PRODUCT_PANEL_SCOPE,
  ProductCategoryRow,
  ProductFieldset,
  ProductKindRow,
  ProductPluginsRow,
  ProductStockTrackingRow,
  ProductTagsRow,
  ProductTextRow,
} from './ProductPanelFields';
import { ProductPanelData } from './ProductPanelData';
import { ProductPanelVariants } from './ProductPanelVariants';
import { ProductPanelImages } from './ProductPanelImages';
import { ProductPriceRow, ProductSizeRows } from './ProductPanelMeasures';
import { AddSubUnitButton, ProductSubUnitsRow } from './ProductPanelSubUnits';
import { ProductBarcodesRow } from './ProductPanelBarcodes';
import { useProductEdit } from './useProductEdit';

/**
 * The product's description. Plugins show it to buyers (a shop's product
 * page), so it is kept as HTML, as old erxes did.
 */
export const ProductDescription = ({
  product,
  fullSize = false,
}: {
  product: Product;
  fullSize?: boolean;
}) => {
  const { t } = useTranslation('product');
  const manage = useCanManageProducts();
  const edit = useProductEdit();

  const props = {
    value: product.description ?? '',
    scope: `${PRODUCT_PANEL_SCOPE}.${product.id}.description`,
    readonly: !manage,
    isHTML: true,
    onSave: (description: string) =>
      edit.mutate({ id: product.id, description: description || null }),
  };

  return fullSize ? (
    <PanelDescriptionEditor {...props} />
  ) : (
    <PanelDescriptionField {...props} label={t('fields.description', 'Description')} />
  );
};

/**
 * The product's fields as record table cells: click a value to edit it. Its Data Extensions
 * fields are among them, under their groups.
 */
export const ProductPanelDetail = ({ product }: { product: ProductWithValues }) => {
  const expanded = usePanelExpanded();

  return (
    <>
      {/* Outside the fieldset, so "Show more" works for a member who may only read. */}
      {!expanded && (
        <div className="border-b px-4 py-1 empty:hidden">
          <ProductDescription product={product} />
        </div>
      )}
      <ProductFieldset>
        <ProductSections product={product} />
      </ProductFieldset>
    </>
  );
};

const ProductSections = ({ product }: { product: ProductWithValues }) => {
  const { t } = useTranslation('product');

  return (
    <>
      <PanelSection title={t('panel.general', 'General')}>
        <ProductPriceRow product={product} />
        <ProductCategoryRow product={product} />
        <ProductKindRow product={product} />
        <ProductTextRow
          product={product}
          code="unit"
          label={t('fields.unit', 'Unit')}
          action={<AddSubUnitButton product={product} />}
        />
        <ProductSubUnitsRow product={product} />
        <ProductTagsRow product={product} />
        <ProductTextRow product={product} code="code" label={t('fields.code', 'Code')} />
        <ProductBarcodesRow product={product} />
        <ProductTextRow
          product={product}
          code="shortName"
          label={t('fields.short-name', 'Short name')}
        />
      </PanelSection>
      <PanelSection title={t('fields.images', 'Images')}>
        <ProductPanelImages product={product} />
      </PanelSection>
      <ProductPanelVariants product={product} />
      {product.kind === 'goods' && (
        <PanelSection title={t('panel.stock-and-size', 'Stock and size')}>
          <ProductStockTrackingRow product={product} />
          <ProductSizeRows product={product} />
        </PanelSection>
      )}
      <div className="border-b px-4 pt-1 pb-4 empty:hidden">
        <ProductPanelData product={product} />
      </div>
      <PanelSection title={t('panel.usage', 'Apps')}>
        <ProductPluginsRow product={product} />
      </PanelSection>
    </>
  );
};
