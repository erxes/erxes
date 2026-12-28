import type { CatalogApp } from '@erxes/core-contract/mcpApps';
import { IconCircleCheckFilled } from '@tabler/icons-react';
import { Button, type ButtonProps } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ConnectorIcon } from '~/modules/assistant/ConnectorIcon';

export const AppTile = ({
  app,
  connected = false,
  ...props
}: Pick<ButtonProps, 'variant' | 'disabled' | 'tabIndex' | 'onClick'> & {
  app: CatalogApp;
  connected?: boolean;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  return (
    <Button className="h-12 w-full justify-start" {...props}>
      <ConnectorIcon iconUrl={app.iconUrl} name={app.name} size="md" />
      <span className="min-w-0 truncate">{app.name}</span>
      {connected && (
        <span className="ml-auto shrink-0 text-(--success-text)">
          <IconCircleCheckFilled aria-hidden className="size-4" />
          <span className="sr-only">{t('connected', 'Connected')}</span>
        </span>
      )}
    </Button>
  );
};
