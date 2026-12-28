import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconAlertTriangle, IconCircleCheck, IconPlug, IconX } from '@tabler/icons-react';
import { Alert, AppBreadcrumb, Button, PageContainer, PageHeader, ScrollArea } from 'erxes-ui';
import { useQueryStates, parseAsString } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { ConnectorSection } from './ConnectorSection';
import { useAppCatalog, useConnectors } from './useConnectors';

/** What the sign-in brought: the app the member picked, or a server's tools. */
const SignedIn = ({ server, app }: { server: McpServer; app: string | null }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const catalog = useAppCatalog();
  const connected = server.apps.find(({ slug }) => slug === app);

  if (app && !connected) {
    const name = catalog.data?.data.find(({ slug }) => slug === app)?.name ?? app;

    return (
      <Alert variant="warning">
        <IconAlertTriangle />
        <Alert.Title>
          {t(
            'app-missing',
            '{{name}} is not connected yet. Pick it again, or connect it in One and sync.',
            {
              name,
            },
          )}
        </Alert.Title>
      </Alert>
    );
  }

  return (
    <Alert>
      <IconCircleCheck />
      <Alert.Title>
        {connected
          ? t('app-connected', '{{name}} is connected', { name: connected.name })
          : t('signed-in', '{{name}} is connected: {{count}} tools', {
              name: server.name,
              count: server.tools.length,
            })}
      </Alert.Title>
    </Alert>
  );
};

const Returned = ({ servers }: { servers: McpServer[] }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  const [params, setParams] = useQueryStates({
    connected: parseAsString,
    error: parseAsString,
    app: parseAsString,
  });

  const server = servers.find((candidate) => candidate.id === params.connected);

  if (!server && !params.error) return null;

  return (
    <div className="relative">
      {server ? (
        <SignedIn server={server} app={params.app} />
      ) : (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <Alert.Title>{t('sign-in-failed', 'Sign-in did not finish. Try again.')}</Alert.Title>
        </Alert>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="absolute top-1.5 right-1.5"
        aria-label={t('dismiss', 'Dismiss')}
        onClick={() => void setParams({ connected: null, error: null, app: null })}
      >
        <IconX />
      </Button>
    </div>
  );
};

export const ConnectorsPage = () => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const can = useCan();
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
      </PageHeader>
      <ScrollArea className="flex-1" fitWidth>
        <div className="mx-auto flex max-w-3xl flex-col gap-8 p-6">
          <QueryState query={connectors}>
            {({ data, appsUrl, popularApps }) => (
              <>
                <Returned servers={data} />
                <ConnectorSection
                  scope="personal"
                  servers={data}
                  appsUrl={appsUrl}
                  popular={popularApps}
                  addable
                />
                <ConnectorSection
                  scope="org"
                  servers={data}
                  appsUrl={appsUrl}
                  popular={popularApps}
                  addable={can('assistant.manage')}
                />
              </>
            )}
          </QueryState>
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
