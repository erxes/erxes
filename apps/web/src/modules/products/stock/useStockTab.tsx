import type { Product } from '@erxes/core-contract';
import { IconBuildingWarehouse } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { lazyPanelView } from '~/modules/side-panel/lazyPanelView';
import type { IRecordSidePanelTab } from '~/modules/side-panel/recordSidePanelTypes';

// Loads with the tab, with the stock screens' words, so a product's panel carries neither.
const StockTab = lazyPanelView(async () => (await import('./StockTab')).StockTab);

/** A product's Stock tab: goods only, since a service has no stock. */
export const useStockTab = (product: Product): IRecordSidePanelTab[] => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });

  if (product.kind !== 'goods') return [];

  return [
    {
      value: 'stock',
      label: t('stock', 'Stock'),
      icon: IconBuildingWarehouse,
      content: <StockTab productId={product.id} />,
    },
  ];
};
