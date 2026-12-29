import type { VaultConnection } from '@erxes/core-contract';
import { IconChevronRight, IconUser } from '@tabler/icons-react';
import { Badge, cn, CONNECTION_CONTENT_TYPE, useCurrentRecord, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { Integration } from '../integrations/catalog';
import {
  IntegrationMark,
  IntegrationStatusBadge,
  useIntegrationText,
} from '../integrations/IntegrationStatusBadge';
import { signedInAccount } from './SignInForm';

interface ConnectionRowProps {
  connection: VaultConnection;
  integration: Integration;
  /** Among other services' connections: say which one it is for, and its state. */
  showService?: boolean;
}

const ConnectionTitle = ({ connection, showService }: Omit<ConnectionRowProps, 'integration'>) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.connection' });
  const active = connection.status === 'active';

  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className={cn('font-medium', !active && 'text-muted-foreground')}>
        {connection.name}
      </span>
      {connection.ownerId !== null && (
        <Badge variant="secondary">
          <IconUser />
          {t('personal-badge', 'only you')}
        </Badge>
      )}
      {!active && !showService && <Badge>{t('off-badge', 'off')}</Badge>}
      {connection.settings.sandbox === true && (
        <Badge variant="warning">{t('sandbox-badge', 'sandbox')}</Badge>
      )}
    </span>
  );
};

/** One connection in a list; a click opens it beside the page. */
export const ConnectionRow = ({ connection, integration, showService }: ConnectionRowProps) => {
  const { t } = useTranslation('settings', { keyPrefix: 'vault' });
  const service = useIntegrationText()(integration).name;
  const { open } = useOpenRecord();
  const current = useCurrentRecord();
  const account = signedInAccount(connection);

  const under = [showService && service, account]
    .filter((words) => words && words !== connection.name)
    .join(' · ');

  const live = integration.status.state === 'attention' ? 'attention' : 'connected';

  const shown =
    current?.contentType === CONNECTION_CONTENT_TYPE && current.contentId === connection.id;

  return (
    <li>
      <button
        type="button"
        aria-current={shown ? 'true' : undefined}
        className={cn(
          'flex w-full items-center gap-3 p-3 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary',
          shown && 'bg-accent',
        )}
        onClick={() => open({ contentType: CONNECTION_CONTENT_TYPE, contentId: connection.id })}
      >
        {showService ? (
          <IntegrationMark integration={integration} size="sm" />
        ) : (
          <integration.icon className="size-4 shrink-0 text-muted-foreground" />
        )}
        <span className="min-w-0 flex-1">
          <ConnectionTitle connection={connection} showService={showService} />
          {under && <span className="block truncate text-xs text-muted-foreground">{under}</span>}
        </span>
        <span className="hidden max-w-56 truncate text-xs text-muted-foreground sm:block">
          {connection.usedBy.length
            ? t('used-by-list', 'Used by {{names}}', { names: connection.usedBy.join(', ') })
            : t('used-by-nothing', 'Not in use')}
        </span>
        {showService && (
          <IntegrationStatusBadge
            status={{ state: connection.status === 'active' ? live : 'off' }}
          />
        )}
        <IconChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
};

/** One service's connections. */
export const ConnectionList = ({
  rows,
}: {
  rows: Pick<ConnectionRowProps, 'connection' | 'integration'>[];
}) => (
  <ul className="divide-y rounded-lg border">
    {rows.map((row) => (
      <ConnectionRow key={row.connection.id} {...row} />
    ))}
  </ul>
);
