import type { IntegrationScope } from '@erxes/core-contract';
import { IconBuilding, IconUser } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Segmented } from '~/components/Segmented';

export const ConnectorScopePicker = ({
  open,
  scope,
  onChange,
}: {
  open: IntegrationScope[];
  scope: IntegrationScope;
  onChange: (scope: IntegrationScope) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.connection' });

  if (open.length < 2) return null;

  return (
    <Segmented
      label={t('scope', 'Who uses it')}
      value={scope}
      onChange={onChange}
      options={[
        { value: 'org', label: t('scope-org', 'Organization'), icon: IconBuilding },
        { value: 'personal', label: t('scope-personal', 'Only me'), icon: IconUser },
      ]}
    />
  );
};
