import type { VaultConnection } from '@erxes/core-contract';
import {
  IconApps,
  IconLock,
  IconPlugConnected,
  IconToggleRight,
  IconUserCircle,
} from '@tabler/icons-react';
import { AppBreadcrumb, Badge, Button, PanelField, PanelSection, useRecordPanel } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { RecordFrame, RecordFrameLoading } from '~/modules/side-panel/RecordFrame';
import type { IRecordViewProps } from '~/modules/side-panel/recordView';
import { SidePanelEmpty, SidePanelFailed } from '~/modules/side-panel/SidePanelEmpty';
import type { Integration } from '../integrations/catalog';
import { useIntegrationText } from '../integrations/IntegrationStatusBadge';
import { ConnectionEdit, useConnectionChanges } from './ConnectionEdit';
import { isOAuthIntegration, SignInAgain, signedInAccount } from './SignInForm';
import { useConnections, useKeyedIntegrations } from './useVault';

/** A connection's page goes back to the integrations. */
const ConnectionBreadcrumb = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'vault' });

  return (
    <AppBreadcrumb
      items={[
        {
          label: t('integrations', 'Integrations'),
          to: paths.settings.integrations,
          icon: IconPlugConnected,
        },
      ]}
    />
  );
};

const Value = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-8 flex-wrap items-center gap-2 px-2 text-sm break-words">
    {children}
  </div>
);

const ConnectionFacts = ({
  integration,
  connection,
}: {
  integration: Integration;
  connection: VaultConnection;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'vault' });
  const { t: fieldT } = useTranslation('settings', { keyPrefix: 'integrations.connection' });
  const { t: panelT } = useTranslation('common', { keyPrefix: 'side-panel' });
  const { update } = useConnectionChanges();
  const active = connection.status === 'active';
  const { name } = useIntegrationText()(integration);
  const account = signedInAccount(connection);

  return (
    <PanelSection title={panelT('general', 'General')}>
      <PanelField icon={IconPlugConnected} label={t('service', 'Service')} cell={false}>
        <Value>{name}</Value>
      </PanelField>
      <PanelField icon={IconToggleRight} label={t('status', 'Status')} cell={false}>
        <Value>
          <Badge variant={active ? 'success' : 'secondary'}>
            {active ? t('active', 'Active') : t('off', 'Off')}
          </Badge>
          <Button
            variant="outline"
            disabled={update.isPending}
            onClick={() =>
              update.mutate({
                key: integration.key,
                id: connection.id,
                status: active ? 'disabled' : 'active',
              })
            }
          >
            {active ? fieldT('turn-off', 'Turn off') : fieldT('turn-on', 'Turn on')}
          </Button>
        </Value>
      </PanelField>
      {isOAuthIntegration(integration) && (
        <PanelField icon={IconUserCircle} label={t('account', 'Account')} cell={false}>
          <Value>
            {account ?? t('account-unknown', 'Not known')}
            <SignInAgain integration={integration} />
          </Value>
        </PanelField>
      )}
      <PanelField icon={IconApps} label={t('used-by', 'Used by')} cell={false}>
        <Value>
          {connection.usedBy.length ? connection.usedBy.join(', ') : t('unused', 'Nothing')}
        </Value>
      </PanelField>
      <PanelField icon={IconLock} label={t('keys', 'Keys')} cell={false}>
        <Value>{t('keys-hidden', 'Stored encrypted. Never shown.')}</Value>
      </PanelField>
    </PanelSection>
  );
};

const ConnectionView = ({
  integration,
  connection,
  ...navigation
}: Omit<IRecordViewProps, 'record'> & {
  integration: Integration;
  connection: VaultConnection;
}) => {
  const panel = useRecordPanel();

  return (
    <RecordFrame
      {...navigation}
      contentType="core:connection"
      icon={IconPlugConnected}
      breadcrumb={<ConnectionBreadcrumb />}
      avatar={<integration.icon className="size-7 flex-none text-primary-text" />}
      title={connection.name}
      detail={
        <>
          <ConnectionFacts integration={integration} connection={connection} />
          <div className="px-4 py-4">
            <ConnectionEdit
              key={connection.id}
              integration={integration}
              connection={connection}
              onRemoved={() => panel?.dismiss()}
            />
          </div>
        </>
      }
    />
  );
};

export const ConnectionPanel = ({ record, onBack, onClose }: IRecordViewProps) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const connections = useConnections();
  const { integrations, loading } = useKeyedIntegrations();
  const connection = connections.data?.data.find(({ id }) => id === record.contentId);
  const integration = integrations.find(({ key }) => key === connection?.key);

  if (connection && integration) {
    return (
      <ConnectionView
        integration={integration}
        connection={connection}
        onBack={onBack}
        onClose={onClose}
      />
    );
  }

  if (connections.isPending || loading) {
    return (
      <RecordFrameLoading
        contentType="core:connection"
        icon={IconPlugConnected}
        breadcrumb={<ConnectionBreadcrumb />}
        onBack={onBack}
        onClose={onClose}
      />
    );
  }

  if (connections.error) {
    return <SidePanelFailed error={connections.error} onBack={onBack} onClose={onClose} />;
  }

  return (
    <SidePanelEmpty
      title={t('not-found-title', 'Nothing here')}
      description={t('record-not-found', 'This record no longer exists.')}
      onBack={onBack}
      onClose={onClose}
    />
  );
};
