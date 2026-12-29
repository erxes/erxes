import type { CatalogApp } from '@erxes/core-contract/mcpApps';
import { IconCircleCheckFilled, IconLoader2 } from '@tabler/icons-react';
import { Button, type ButtonProps } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ConnectorIcon } from '~/modules/assistant/ConnectorIcon';

export const AppTile = ({
  app,
  connected = false,
  connecting,
  onConnect,
  ...props
}: Pick<ButtonProps, 'variant' | 'tabIndex'> & {
  app: CatalogApp;
  connected?: boolean;
  /** The app being connected now; the others wait for it. */
  connecting: string | null;
  onConnect: (slug: string) => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  return (
    <Button
      className="h-12 w-full justify-start"
      disabled={connecting !== null}
      onClick={() => onConnect(app.slug)}
      {...props}
    >
      <ConnectorIcon iconUrl={app.iconUrl} name={app.name} size="md" />
      <span className="min-w-0 truncate">{app.name}</span>
      {connecting === app.slug && (
        <IconLoader2 aria-hidden className="ml-auto size-4 shrink-0 animate-spin" />
      )}
      {connected && (
        <span className="ml-auto shrink-0 text-(--success-text)">
          <IconCircleCheckFilled aria-hidden className="size-4" />
          <span className="sr-only">{t('connected', 'Connected')}</span>
        </span>
      )}
    </Button>
  );
};
