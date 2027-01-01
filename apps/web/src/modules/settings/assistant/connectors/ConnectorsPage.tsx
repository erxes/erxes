import { IconPlug, IconPlugConnected } from '@tabler/icons-react';
import { AppBreadcrumb, Button, PageContainer, PageHeader, ScrollArea } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { useMayOpenIntegrations } from '../../integrations/useMayOpenIntegrations';
import { ConnectorSection } from './ConnectorSection';
import { SignInReturned } from './SignInReturned';
import { useConnectors } from './useConnectors';

/** Settings › Connectors: the member's own apps and MCP servers; the organisation's are integrations. */
export const ConnectorsPage = () => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const can = useCan();
  const mayOpenIntegrations = useMayOpenIntegrations();
  const connectors = useConnectors();

  if (!can('assistant.chat')) return <Navigate to={paths.settings.root} replace />;

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              {
                label: t('title', 'Connectors'),
                to: paths.settings.assistantConnectors,
                icon: IconPlug,
              },
            ]}
          />
        </PageHeader.Start>
        {mayOpenIntegrations && (
          <PageHeader.End>
            <Button variant="outline" render={<Link to={paths.settings.integrations} />}>
              <IconPlugConnected />
              {t('organization-integrations', 'Organization integrations')}
            </Button>
          </PageHeader.End>
        )}
      </PageHeader>
      <ScrollArea className="flex-1" fitWidth>
        <div className="mx-auto flex max-w-3xl flex-col gap-8 p-6">
          <QueryState query={connectors}>
            {({ data, appsEnabled, popularApps }) => {
              const own = data.filter(({ scope }) => scope === 'personal');

              return (
                <>
                  <SignInReturned servers={own} />
                  <ConnectorSection servers={own} appsEnabled={appsEnabled} popular={popularApps} />
                </>
              );
            }}
          </QueryState>
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
