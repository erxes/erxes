import type { ProductWithValues } from '@erxes/core-contract';
import { IconAlignLeft, IconPackage } from '@tabler/icons-react';
import { AppBreadcrumb, usePanelExpanded } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { RecordFrame, RecordFrameLoading } from '~/modules/side-panel/RecordFrame';
import type { IRecordSidePanelTab } from '~/modules/side-panel/recordSidePanelTypes';
import type { IRecordViewProps } from '~/modules/side-panel/recordView';
import { SidePanelFailed } from '~/modules/side-panel/SidePanelEmpty';
import { useStockTab } from '../stock/useStockTab';
import { useProduct } from '../useProducts';
import { ProductPanelActions } from './ProductPanelActions';
import { ProductDescription, ProductPanelDetail } from './ProductPanelDetail';
import { ProductFieldset, ProductPanelName } from './ProductPanelFields';
import { ProductAvatar } from './ProductPanelImages';
import { ProductPanelSubtitle } from './ProductPanelSubtitle';

const DESCRIPTION_TAB = 'description';

/** Goods' Stock; a full page adds Description, as for contacts. */
const useProductTabs = (product: ProductWithValues): IRecordSidePanelTab[] => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const expanded = usePanelExpanded();
  const stockTab = useStockTab(product);

  if (!expanded) return stockTab;

  return [
    ...stockTab,
    {
      value: DESCRIPTION_TAB,
      label: t('description', 'Description'),
      icon: IconAlignLeft,
      content: <ProductDescription product={product} fullSize />,
    },
  ];
};

/** The product page's way back: the products list. */
const ProductBreadcrumb = () => {
  const { t } = useTranslation('product');

  return (
    <AppBreadcrumb
      items={[{ label: t('products', 'Products'), to: paths.products.list, icon: IconPackage }]}
    />
  );
};

/** A loaded product. */
const ProductPanelView = ({
  product,
  ...navigation
}: Omit<IRecordViewProps, 'record'> & { product: ProductWithValues }) => (
  <RecordFrame
    {...navigation}
    contentType="core:product"
    icon={IconPackage}
    breadcrumb={<ProductBreadcrumb />}
    avatar={<ProductAvatar product={product} className="size-9" />}
    title={
      <ProductFieldset>
        <ProductPanelName product={product} />
      </ProductFieldset>
    }
    subtitle={<ProductPanelSubtitle product={product} />}
    actions={<ProductPanelActions product={product} />}
    detail={<ProductPanelDetail product={product} />}
    tabs={useProductTabs(product)}
    pageTab={DESCRIPTION_TAB}
  />
);

/** A saved product in the side panel, or on its own page (`/products/:id`). */
export const ProductPanel = ({ record, ...navigation }: IRecordViewProps) => {
  const query = useProduct(record.contentId);

  if (query.data) return <ProductPanelView product={query.data} {...navigation} />;

  if (query.isPending) {
    return (
      <RecordFrameLoading
        {...navigation}
        contentType="core:product"
        icon={IconPackage}
        breadcrumb={<ProductBreadcrumb />}
      />
    );
  }

  return <SidePanelFailed error={query.error} {...navigation} />;
};
