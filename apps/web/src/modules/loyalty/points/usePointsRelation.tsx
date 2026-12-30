import type { LoyaltyOwnerType } from '@erxes/core-contract';
import { IconCoins } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import { lazyPanelView } from '~/modules/side-panel/lazyPanelView';
import type { IRecordRelation } from '~/modules/side-panel/recordSidePanelTypes';

// Loads with the tab, with the loyalty screens' words, so a contact's panel carries neither.
const PointsTab = lazyPanelView(async () => (await import('./PointsTab')).PointsTab);

/** The Points line of a customer's or company's Related list; none without loyalty.view. */
export const usePointsRelation = (
  ownerType: LoyaltyOwnerType,
  ownerId: string,
): IRecordRelation[] => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const can = useCan();

  if (!can('loyalty.view')) return [];

  return [
    {
      value: 'points',
      label: t('points', 'Points'),
      icon: IconCoins,
      content: <PointsTab ownerType={ownerType} ownerId={ownerId} />,
    },
  ];
};
