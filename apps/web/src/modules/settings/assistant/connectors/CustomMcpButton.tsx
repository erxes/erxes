import type { IntegrationScope } from '@erxes/core-contract';
import { IconPlus } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AddConnectorSheet } from './ConnectorSheet';

/** Adds a custom MCP server for the member or the organisation. */
export const CustomMcpButton = ({
  scope,
  returnTo,
}: {
  scope: IntegrationScope;
  /** The page a sign-in comes back to, when it isn't Connectors. */
  returnTo?: string;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const [adding, setAdding] = useState(false);

  return (
    <>
      <Button variant="outline" onClick={() => setAdding(true)}>
        <IconPlus />
        {t('custom', 'Custom MCP')}
      </Button>
      {adding && (
        <AddConnectorSheet scope={scope} returnTo={returnTo} onClose={() => setAdding(false)} />
      )}
    </>
  );
};
