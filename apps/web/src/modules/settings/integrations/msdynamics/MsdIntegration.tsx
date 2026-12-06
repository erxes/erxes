import type { MsdSyncKind } from '@erxes/core-contract';
import { useTranslation } from 'react-i18next';
import type { Integration } from '../catalog';
import { ConnectionsIntegration } from '../ConnectionsIntegration';
import { MsdCheckTab } from './MsdCheckTab';
import { MsdHistoryTab } from './MsdHistoryTab';
import { MsdOrdersTab } from './MsdOrdersTab';

const CHECK_TABS: [MsdSyncKind, string][] = [
  ['products', 'Check products'],
  ['categories', 'Check categories'],
  ['prices', 'Check prices'],
  ['customers', 'Check customers'],
];

/**
 * Microsoft Dynamics' page: its connection, then 3.x's MSDynamic pages as tabs —
 * the check pages, the sales orders paid invoices became, and the sync history.
 */
export const MsdIntegration = ({ integration }: { integration: Integration }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.msdynamics' });

  return (
    <ConnectionsIntegration
      integration={integration}
      tabs={[
        ...CHECK_TABS.map(([kind, label]) => ({
          value: kind,
          label: t(`tab.${kind}`, label),
          content: <MsdCheckTab key={kind} kind={kind} />,
        })),
        { value: 'orders', label: t('tab.orders', 'Check orders'), content: <MsdOrdersTab /> },
        { value: 'history', label: t('tab.history', 'Sync history'), content: <MsdHistoryTab /> },
      ]}
    />
  );
};
