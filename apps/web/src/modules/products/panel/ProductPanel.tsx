import type { ProductWithValues } from '@erxes/core-contract';
import { IconAlignLeft, IconId } from '@tabler/icons-react';
import { Skeleton, Spinner, usePanelExpanded } from 'erxes-ui';
import { type IRecordSidePanelTab, RecordSidePanel } from '~/modules/side-panel/RecordSidePanel';
import { useTranslation } from 'react-i18next';
import { ContactPanelIdentity } from '~/modules/side-panel/details/ContactPanelActions';
import type { IRecordViewProps } from '~/modules/side-panel/recordView';
import { SidePanelFailed } from '~/modules/side-panel/SidePanelEmpty';
import { useSidePanel } from '~/modules/side-panel/useSidePanel';
import { useStockTab } from '../stock/useStockTab';
import { useProduct } from '../useProducts';
import { ProductPageHeader, ProductPanelActions } from './ProductPanelActions';
import { ProductDescription, ProductPanelDetail } from './ProductPanelDetail';
import { ProductFieldset, ProductPanelName } from './ProductPanelFields';
import { ProductAvatar } from './ProductPanelImages';

const DETAIL_TAB = 'detail';
const DESCRIPTION_TAB = 'description';

/**
 * Detail (its own fields and the Data Extensions ones) and, for goods, Stock; a full page adds
 * Description, as for contacts.
 */
const useProductTabs = (product: ProductWithValues): IRecordSidePanelTab[] => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const expanded = usePanelExpanded();
  const stockTab = useStockTab(product);

  const tabs: IRecordSidePanelTab[] = [
    {
      value: DETAIL_TAB,
      label: t('detail', 'Detail'),
      icon: IconId,
      content: <ProductPanelDetail product={product} />,
    },
    ...stockTab,
  ];

  if (!expanded) return tabs;

  return [
    ...tabs,
    {
      value: DESCRIPTION_TAB,
      label: t('description', 'Description'),
      icon: IconAlignLeft,
      content: <ProductDescription product={product} fullSize />,
    },
  ];
};

/** A loaded product: its header, then its tabs. */
const ProductPanelView = ({
  product,
  onBack,
  onClose,
}: Omit<IRecordViewProps, 'record'> & { product: ProductWithValues }) => {
  const expanded = usePanelExpanded();
  const { tab: selectedTab, setTab } = useSidePanel();
  const tabs = useProductTabs(product);
  const avatar = <ProductAvatar product={product} />;

  const name = (
    <ProductFieldset>
      <ProductPanelName product={product} />
    </ProductFieldset>
  );

  const tab =
    selectedTab && tabs.some((entry) => entry.value === selectedTab) ? selectedTab : DETAIL_TAB;

  return (
    <>
      {expanded ? (
        <ProductPageHeader product={product} />
      ) : (
        <RecordSidePanel.Header
          avatar={avatar}
          title={name}
          actions={<ProductPanelActions product={product} />}
          onBack={onBack}
          onClose={onClose}
        />
      )}
      <RecordSidePanel.Layout
        tabs={tabs}
        value={tab}
        onValueChange={setTab}
        visibleCount={8}
        overviewTab={DETAIL_TAB}
        overviewHeader={<ContactPanelIdentity title={name} avatar={avatar} />}
        expandedDefaultTab={DESCRIPTION_TAB}
      />
    </>
  );
};

/** A saved product in the side panel, or on its own page (`/products/:id`). */
export const ProductPanel = ({ record, onBack, onClose }: IRecordViewProps) => {
  const query = useProduct(record.contentId);

  if (query.data)
    return <ProductPanelView product={query.data} onBack={onBack} onClose={onClose} />;

  if (query.isPending) {
    return (
      <>
        <RecordSidePanel.Header
          avatar={<Skeleton radius="sm" className="size-7 flex-none" />}
          title={<Skeleton className="h-4 w-32" />}
          onBack={onBack}
          onClose={onClose}
        />
        <Spinner area="lg" />
      </>
    );
  }

  return <SidePanelFailed error={query.error} onBack={onBack} onClose={onClose} />;
};
