import type { McpServer } from '@erxes/core-contract/mcpServers';
import { IconAlertTriangle, IconCircleCheck, IconPlug, IconPlus, IconX } from '@tabler/icons-react';
import {
  Alert,
  AppBreadcrumb,
  Button,
  Empty,
  PageContainer,
  PageHeader,
  ScrollArea,
} from 'erxes-ui';
import { useQueryStates, parseAsString } from 'nuqs';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { ConnectorRow } from './ConnectorRow';
import { AddConnectorSheet, EditConnectorSheet } from './ConnectorSheet';
import { useConnectors } from './useConnectors';

const NoConnectors = ({ onAdd }: { onAdd: () => void }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  return (
    <Empty>
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconPlug />
        </Empty.Media>
        <Empty.Title>{t('empty', 'No connectors yet')}</Empty.Title>
        <Empty.Description>
          {t('empty-description', 'Give the assistant tools from any MCP server.')}
        </Empty.Description>
      </Empty.Header>
      <Empty.Content>
        <Button onClick={onAdd}>
          <IconPlus />
          {t('add', 'Add connector')}
        </Button>
      </Empty.Content>
    </Empty>
  );
};

const Returned = ({ servers }: { servers: McpServer[] }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const [params, setParams] = useQueryStates({ connected: parseAsString, error: parseAsString });
  const server = servers.find((candidate) => candidate.id === params.connected);

  if (!server && !params.error) return null;

  return (
    <div className="relative">
      {server ? (
        <Alert>
          <IconCircleCheck />
          <Alert.Title>
            {t('signed-in', '{{name}} is connected: {{count}} tools', {
              name: server.name,
              count: server.tools.length,
            })}
          </Alert.Title>
        </Alert>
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
        onClick={() => void setParams({ connected: null, error: null })}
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
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<McpServer | null>(null);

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
        <PageHeader.End>
          <Button onClick={() => setAdding(true)}>
            <IconPlus />
            {t('add', 'Add connector')}
          </Button>
        </PageHeader.End>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 p-6">
          <QueryState
            query={connectors}
            isEmpty={({ data }) => !data.length}
            empty={<NoConnectors onAdd={() => setAdding(true)} />}
          >
            {({ data }) => (
              <>
                <Returned servers={data} />
                <ul className="flex flex-col gap-3">
                  {data.map((server) => (
                    <ConnectorRow
                      key={server.id}
                      server={server}
                      onEdit={() => setEditing(server)}
                    />
                  ))}
                </ul>
              </>
            )}
          </QueryState>
        </div>
      </ScrollArea>
      <AddConnectorSheet open={adding} onOpenChange={setAdding} />
      {editing && <EditConnectorSheet server={editing} onClose={() => setEditing(null)} />}
    </PageContainer>
  );
};
